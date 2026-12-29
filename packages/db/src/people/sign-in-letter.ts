import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { type OwnSignInAction, type Transaction } from '../audit.js';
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
 * Adds the email about a change to the queue, in the transaction of the change. `since` is when it
 * took place, if that was before now. The key is random: one request id can come with two changes.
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
    await tx.transaction((step) =>
      step.insert(mailQueue).values({ organisationId, userId, kind: OWN_SIGN_IN, key, createdAt }),
    );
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
