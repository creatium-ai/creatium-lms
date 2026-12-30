import { eq, sql, type SQL } from 'drizzle-orm';
import { mailQueue } from '../schema.js';
import { type Database } from '../sign-in.js';
import { endPause, pauseAll, waitAfter } from './pause.js';
import { GIVE_UP_AFTER_HOURS } from './sendable.js';
import { type TakenEmail } from './take.js';

// How an email went. A server that was given up on may still say so afterwards.

export interface Failure {
  /** A short code. Never the mail server's words. */
  failure: string;
  /**
   * `later`: the mail server certainly does not have it, and asks to try another time, or gave no
   * answer for this one alone.
   * `refused`: it does not have it, and says it never takes it. `unsure`: it may have it, and does
   * not answer. `unusable`: it cannot be reached, or lets nobody send.
   */
  is: 'later' | 'refused' | 'unsure' | 'unusable';
}

/**
 * A provider also refuses everybody for a while, for a day after its daily limit. So these are the
 * hours to wait after each refusal, and the one after the last of them is final.
 */
const WAITS = [1, 4, 12, 24];
const afterRefusal = sql`60 * coalesce((${sql.param(WAITS)}::int[])[${mailQueue.refusals} + 1], 0)`;

const mine = ({ claim }: TakenEmail) => eq(mailQueue.claim, claim);
const tries = sql`${mailQueue.tries} + 1`;

const ended = (state: 'sent' | 'failed' | 'unsure', failure: string | null) => ({
  ...{ state, failure, tries, endedAt: sql`now()` },
});
const again = (minutes: SQL, failure: string) => ({
  lastDelivery: sql`${mailQueue.claim}`,
  ...{ state: 'waiting' as const, failure, tries, claim: null, endedAt: null },
  sendAt: sql`now() + make_interval(mins => ${minutes})`,
});

export function emailSent(db: Database, taken: TakenEmail): Promise<void> {
  return db.transaction(async (tx) => {
    await tx.update(mailQueue).set(ended('sent', null)).where(mine(taken));
    await endPause(tx);
  });
}

const refused = (failure: string) => {
  const isLast = sql`${mailQueue.refusals} + 1 > ${WAITS.length}`;
  return {
    ...again(afterRefusal, failure),
    refusals: sql`${mailQueue.refusals} + 1`,
    // Longer than twelve hours in all, so those start again with the next try.
    giveUpAt: sql`now() + make_interval(mins => ${afterRefusal}, hours => ${GIVE_UP_AFTER_HOURS})`,
    state: sql`case when ${isLast} then 'failed' else 'waiting' end`,
    endedAt: sql`case when ${isLast} then now() end`,
  };
};

const valuesOf = ({ failure, is }: Failure) => {
  if (is === 'refused') {
    return refused(failure);
  }
  return is === 'unsure' ? ended(is, failure) : again(waitAfter(tries), failure);
};

/**
 * Writes down a failure. One that is about the mail server, and not about this email, pauses all
 * sending. Gives the minutes when a pause begins.
 */
export function emailFailed(
  db: Database,
  taken: TakenEmail,
  how: Failure,
): Promise<number | undefined> {
  return db.transaction(async (tx) => {
    await tx.update(mailQueue).set(valuesOf(how)).where(mine(taken));
    return how.is === 'unsure' || how.is === 'unusable' ? pauseAll(tx) : undefined;
  });
}

/** A fault of the LMS itself. It says nothing of the mail server. */
export async function emailNotWritten(db: Database, taken: TakenEmail): Promise<void> {
  await db
    .update(mailQueue)
    .set(again(waitAfter(tries), 'NOT_WRITTEN'))
    .where(mine(taken));
}

/** There is nothing left to say in it. */
export async function dropEmail(db: Database, taken: TakenEmail): Promise<void> {
  await db.delete(mailQueue).where(mine(taken));
}
