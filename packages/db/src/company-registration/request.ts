import { and, eq, gt, isNull, lt, lte, ne, sql, type SQLWrapper } from 'drizzle-orm';
import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import {
  countWrongCode,
  forgetOldWrongCodes,
  guessedTooOften,
} from '../company-sign-up-guesses.js';
import { recordInviteChange, setLinkInHand } from '../invites/link.js';
import { type NewLink } from '../invites/types.js';
import { insertPerson } from '../people/edit.js';
import { companyJoinRequests as requests, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { joinableCompany, type JoinableCompany } from './joinable.js';

type Request = typeof requests.$inferSelect;
type NewRequest = Pick<Request, 'id' | 'organisationId' | 'email' | 'codeHash'> & {
  lifetimeMs: number;
};

/** `link`: they are in, and the link just made opens the last step. `waiting`: for an admin. */
export type CheckedJoin =
  | { kind: 'link'; personId: string; organisationId: string }
  | { kind: 'waiting'; organisationId: string };

interface Attempt {
  id: string;
  maxTries: number;
  /** For whoever is let in. Nothing opens with it until the code was right. */
  link: NewLink;
  /** How long a request waits for an admin. */
  waitMs: number;
}

const inMs = (ms: number) => sql`clock_timestamp() + ${ms} * interval '1 millisecond'`;
const emailLock = (email: SQLWrapper | string) =>
  sql`pg_advisory_xact_lock(hashtextextended('company_join_requests.email:' || ${email}, 0))`;

/** After so many wrong tries in a day, the next codes for an address are longer. */
const MOST_WRONG = 5;
const joining = (email: string): string => `join:${email.toLowerCase()}`;

export const needsLongCode = (db: Database, email: string): Promise<boolean> =>
  guessedTooOften(db, joining(email), MOST_WRONG);

/** Each request keeps its own code and expiry. Those that ran out go, whatever they waited for. */
export async function saveJoinRequest(
  db: Database,
  { email, lifetimeMs, ...request }: NewRequest,
): Promise<void> {
  await forgetOldWrongCodes(db);
  await db.delete(requests).where(lte(requests.expiresAt, sql`now()`));
  await db
    .insert(requests)
    .values({ ...request, email: email.toLowerCase(), expiresAt: inMs(lifetimeMs) });
}

/** One try at a code. Right or wrong it counts, so the caller must commit either way. */
async function takeTry(
  tx: Transaction,
  { id, maxTries }: Attempt,
  verify: (codeHash: string) => boolean,
): Promise<Request | undefined> {
  const [asked] = await tx
    .select({ email: requests.email })
    .from(requests)
    .where(eq(requests.id, id));
  const about = asked?.email ?? id;
  await tx.execute(sql`select ${emailLock(about)}`);
  const [held] = await tx
    .update(requests)
    .set({ tries: sql`${requests.tries} + 1` })
    .where(
      and(
        eq(requests.id, id),
        isNull(requests.confirmedAt),
        lt(requests.tries, maxTries),
        gt(requests.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning();
  if (held && verify(held.codeHash)) {
    return held;
  }
  await countWrongCode(tx, joining(about));
  return undefined;
}

async function waitForAdmin(tx: Transaction, { id, organisationId, email }: Request, ms: number) {
  await holdOpenCompany(tx, organisationId, 'share');
  // Asked twice: the newest one waits.
  await tx
    .delete(requests)
    .where(
      and(
        eq(requests.organisationId, organisationId),
        eq(requests.email, email),
        ne(requests.id, id),
      ),
    );
  await tx
    .update(requests)
    .set({ confirmedAt: sql`clock_timestamp()`, expiresAt: inMs(ms) })
    .where(eq(requests.id, id));
}

/** A person without any role, or the one who came this far before, and the link that is theirs. */
async function letIn(
  tx: Transaction,
  { organisationId, email }: Request,
  { waitingPerson }: JoinableCompany,
  link: NewLink,
): Promise<string | undefined> {
  const nobody = nobodyIn(organisationId);
  const made = waitingPerson
    ? undefined
    : await insertPerson(tx, nobody, { email, displayName: null });
  const personId = waitingPerson ?? made?.id;
  if (!personId) {
    return undefined;
  }
  // A new person held the company already, and more strongly where places are counted.
  if (waitingPerson) {
    await holdOpenCompany(tx, organisationId, 'share');
  }
  // Their first sign-in, or an admin, may have changed them since they were read.
  const [person] = await tx.select().from(users).where(eq(users.id, personId)).for('update');
  if (person.externalId !== null || person.status !== 'invited') {
    return undefined;
  }
  await setLinkInHand(tx, { organisationId, userId: personId }, link);
  await recordInviteChange(tx, nobody, personId);
  await recordAudit(tx, nobody, { action: 'person.joined', targetId: personId, details: {} });
  return personId;
}

/**
 * What a right code leads to. Whether the address may join is asked again: much can have changed
 * since the mail. Undefined when it was not right, or nothing came of it, and never why.
 */
export function checkJoinRequest(
  db: Database,
  attempt: Attempt,
  verify: (codeHash: string) => boolean,
): Promise<CheckedJoin | undefined> {
  return db.transaction(async (tx) => {
    const request = await takeTry(tx, attempt, verify);
    if (!request) {
      return undefined;
    }
    const { organisationId, email } = request;
    const company = await joinableCompany(tx, { organisationId }, email);
    if (!company) {
      return undefined;
    }
    if (company.needsApproval && !company.waitingPerson) {
      await waitForAdmin(tx, request, attempt.waitMs);
      return { kind: 'waiting', organisationId };
    }
    const personId = await letIn(tx, request, company, attempt.link);
    await tx.delete(requests).where(eq(requests.id, request.id));
    return personId === undefined ? undefined : { kind: 'link', personId, organisationId };
  });
}
