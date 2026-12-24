import { createHash } from 'node:crypto';
import { and, count, eq, gt, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { type Transaction } from './audit.js';
import { closedCompanyEmail, openOrganisation } from './company-access.js';
import { insertRole } from './people/roles.js';
import {
  companySignUps as signUps,
  companySignUpWrongCodes as wrongCodes,
  organisations,
  users,
} from './schema.js';
import { type Database } from './sign-in.js';

type Pending = typeof signUps.$inferSelect;
type NewCode = Pick<Pending, 'id' | 'email' | 'name' | 'slug' | 'codeHash'> & {
  lifetimeMs: number;
};

interface Attempt {
  id: string;
  maxTries: number;
}

interface Confirmation extends Attempt {
  maxCompanies?: number;
  role: string;
  /** What to call the person until they choose a name themselves. */
  displayName: (email: string) => string;
}

interface NewAdmin {
  personId: string;
  organisationId: string;
  email: string;
}

interface Account {
  verify: (codeHash: string) => boolean;
  /** Throw on refusal so that the company and this try are rolled back together. */
  provision: (person: NewAdmin) => Promise<void>;
}

interface RightCode {
  email: string;
  /** The email is somebody's here. `confirmCompanySignUp` makes no company for them. */
  known: boolean;
  /** Too many wrong codes in the last day, so this one may be a guess. */
  guessed: boolean;
}

type Confirmed = 'created' | 'invalid' | { taken: string } | 'full';

/** Sign-in sees the whole install. Even a deactivated person's email is still theirs. */
export async function companyEmailKnown(
  db: Database,
  email: string,
  except?: string,
): Promise<boolean> {
  const [found] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, sql`lower(${email})`), except ? ne(users.id, except) : undefined))
    .limit(1);
  return found !== undefined;
}

/**
 * A resend replaces the id as well as the hash. The unique email serialises it with confirmation.
 * After a completed sign-up it takes the row over: the email is known by then, so the new code can
 * sign that person in, and never makes a second company.
 */
export async function saveCompanySignUp(
  db: Database,
  { email, lifetimeMs, ...code }: NewCode,
): Promise<void> {
  await db.delete(wrongCodes).where(lte(wrongCodes.typedAt, aDayAgo));
  await db
    .delete(signUps)
    .where(
      and(
        lte(signUps.expiresAt, sql`now()`),
        or(isNull(signUps.organisationId), openOrganisation(signUps.organisationId)),
      ),
    );
  const fresh = {
    ...code,
    expiresAt: sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`,
  };
  await db
    .insert(signUps)
    .values({ ...fresh, email: sql`lower(${email})` })
    .onConflictDoUpdate({
      target: signUps.email,
      set: { ...fresh, tries: 0, organisationId: null, personId: null },
    });
}

// Postgres rechecks the conditions after a competing update commits. This also holds the row
// for the rest of confirmation, so a second correct guess cannot provision a second account.
async function takeTry(tx: Transaction, { id, maxTries }: Attempt) {
  const [held] = await tx
    .update(signUps)
    .set({ tries: sql`${signUps.tries} + 1` })
    .where(
      and(
        eq(signUps.id, id),
        isNull(signUps.personId),
        lt(signUps.tries, maxTries),
        gt(signUps.expiresAt, sql`clock_timestamp()`),
      ),
    )
    .returning();
  return held;
}

/** As the sign-in page locks an account for a while, but nobody is locked out by this one. */
const MOST_WRONG = 10;
const aDayAgo = sql`clock_timestamp() - interval '1 day'`;
const digestOf = (email: string): string => createHash('sha256').update(email).digest('hex');

async function guessedTooOften(tx: Transaction, email: string): Promise<boolean> {
  const [row] = await tx
    .select({ wrong: count() })
    .from(wrongCodes)
    .where(and(eq(wrongCodes.emailHash, digestOf(email)), gt(wrongCodes.typedAt, aDayAgo)));
  return row.wrong >= MOST_WRONG;
}

/**
 * Trades a right code for another secret, for whoever goes on to confirm. The old code is gone in
 * the same step. A wrong one costs a try, as at confirmation. Undefined when it was not right, and
 * always for a closed company's email. The row is held, so the codes typed for one email are counted
 * one after the other.
 */
export function checkCompanySignUp(
  db: Database,
  { lifetimeMs, codeHash, ...attempt }: Attempt & { lifetimeMs: number; codeHash: string },
  verify: (codeHash: string) => boolean,
): Promise<RightCode | undefined> {
  return db.transaction(async (tx) => {
    const pending = await takeTry(tx, attempt);
    if (!pending) {
      return undefined;
    }
    const { id, email } = pending;
    if (!verify(pending.codeHash)) {
      await tx.insert(wrongCodes).values({ emailHash: digestOf(email) });
      return undefined;
    }
    if (await closedCompanyEmail(tx, email)) {
      return undefined;
    }
    const expiresAt = sql`clock_timestamp() + ${lifetimeMs} * interval '1 millisecond'`;
    await tx.update(signUps).set({ codeHash, tries: 0, expiresAt }).where(eq(signUps.id, id));
    return {
      email,
      known: await companyEmailKnown(tx, email),
      guessed: await guessedTooOften(tx, email),
    };
  });
}

/** Creations wait for each other here. Only an install with a cap on companies needs it. */
export async function holdCompanyCount(tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended('company_sign_ups.capacity', 0))`,
  );
}

/** Holds the count until the end of the transaction, so the last place is given out once. */
export async function atCapacity(tx: Transaction, max: number | undefined): Promise<boolean> {
  if (max === undefined) {
    return false;
  }
  await holdCompanyCount(tx);
  const [row] = await tx.select({ total: count() }).from(organisations);
  return row.total >= max;
}

/** A direct grant in this company only. No bootstrap or recovery of other administrators. */
async function createCompany(
  tx: Transaction,
  pending: Pending,
  { role, displayName }: Confirmation,
) {
  const { name, slug, email } = pending;
  const [company] = await tx
    .insert(organisations)
    .values({ name, slug })
    .onConflictDoNothing({ target: organisations.slug })
    .returning({ id: organisations.id });
  if (!company) {
    return undefined;
  }
  const organisationId = company.id;
  const [person] = await tx
    .insert(users)
    .values({ organisationId, email, displayName: displayName(email) })
    .returning({ id: users.id });
  await insertRole(tx, { organisationId, id: null, requestId: null }, { userId: person.id, role });
  await tx
    .update(signUps)
    .set({ organisationId, personId: person.id })
    .where(eq(signUps.id, pending.id));
  return { organisationId, personId: person.id, email };
}

class EmailClaimed extends Error {}

export function confirmCompanySignUp(
  db: Database,
  request: Confirmation,
  account: Account,
): Promise<Confirmed> {
  return db
    .transaction<Confirmed>(async (tx) => {
      const pending = await takeTry(tx, request);
      if (
        !pending ||
        !account.verify(pending.codeHash) ||
        (await companyEmailKnown(tx, pending.email))
      ) {
        return 'invalid';
      }
      if (await atCapacity(tx, request.maxCompanies)) {
        return 'full';
      }
      const person = await createCompany(tx, pending, request);
      if (!person) {
        return { taken: pending.slug };
      }
      await account.provision(person);
      // An invite or directory update can commit while we wait for the sign-in server. Two
      // people waiting with one email would prevent either of them from signing in.
      if (await companyEmailKnown(tx, pending.email, person.personId)) {
        throw new EmailClaimed();
      }
      return 'created';
    })
    .catch((error: unknown) => {
      if (error instanceof EmailClaimed) {
        return 'invalid' as const;
      }
      throw error;
    });
}
