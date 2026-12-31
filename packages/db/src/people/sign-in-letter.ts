import { randomUUID } from 'node:crypto';
import { and, eq, gte, sql } from 'drizzle-orm';
import { type OwnSignInAction, type Transaction } from '../audit.js';
import { sameAccount } from '../mail-queue/account.js';
import { OWN_SIGN_IN, type TakenEmail } from '../mail-queue/index.js';
import { mailQueue, organisations, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type PeopleActor } from './types.js';

export interface SignInActor extends PeopleActor {
  /** Told when the email could not be queued. The change stands all the same. */
  noticeFailed?: (action: OwnSignInAction) => void;
}

/** What an email about a change to somebody's own sign-in says. */
export interface OwnSignInLetter {
  to: string;
  company: { name: string; slug: string | null };
  action: OwnSignInAction;
  changedAt: Date;
}

/**
 * One account at a time, until the change is stored: it can be somebody in several companies, whose
 * changes would not see each other. Without an account it is the person.
 */
const lockAccount = (tx: Transaction, userId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(
    'own_sign_in:' || coalesce(external_id, id::text), 0)) from users where id = ${userId}`);

/** Whether an email is there of this change, of `since`, that was seen in another company first. */
async function isToldOf(
  tx: Transaction,
  userId: string,
  action: OwnSignInAction,
  since: Date,
): Promise<boolean> {
  const told = and(
    sql`${mailQueue.userId} = any (${sameAccount(sql`${userId}`)})`,
    eq(mailQueue.kind, OWN_SIGN_IN),
    sql`split_part(${mailQueue.key}, ' ', 1) = ${action}`,
    gte(mailQueue.createdAt, since),
  );
  return (await tx.select({ id: mailQueue.id }).from(mailQueue).where(told).limit(1)).length > 0;
}

/**
 * Adds the email about a change to the queue, in the transaction of the change. `since` is when it
 * took place, if that was before now. Each company of the account may see such a change, and the
 * first one tells of it. The key is random: one request id can come with two changes.
 * In a savepoint, so that a failure here undoes neither the change nor its record.
 */
export async function queueSignInChange(
  tx: Transaction,
  { organisationId, id: userId, noticeFailed }: SignInActor,
  action: OwnSignInAction,
  since?: Date,
): Promise<void> {
  const key = `${action} ${randomUUID()}`;
  // Not the start of the transaction: a change that waited for another one came after it.
  const createdAt = since ?? sql`clock_timestamp()`;
  try {
    await tx.transaction(async (step) => {
      await lockAccount(step, userId);
      if (since && (await isToldOf(step, userId, action, since))) {
        return;
      }
      const row = { organisationId, userId, kind: OWN_SIGN_IN, key, createdAt };
      await step.insert(mailQueue).values(row);
    });
  } catch {
    noticeFailed?.(action);
  }
}

/**
 * Read right before sending. It goes to a person deactivated meanwhile, too: it warns the owner of
 * the account. Their address is the one they had at the change, as nobody can change it once they
 * have signed in.
 */
export async function readOwnSignInLetter(
  db: Database,
  { claim }: TakenEmail,
): Promise<OwnSignInLetter | undefined> {
  const [letter] = await db
    .select({
      to: users.email,
      company: { name: organisations.name, slug: organisations.slug },
      action: sql<OwnSignInAction>`split_part(${mailQueue.key}, ' ', 1)`,
      changedAt: mailQueue.createdAt,
    })
    .from(mailQueue)
    .innerJoin(users, eq(users.id, mailQueue.userId))
    .innerJoin(organisations, eq(organisations.id, mailQueue.organisationId))
    .where(eq(mailQueue.claim, claim));
  return letter;
}
