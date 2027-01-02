import { sql, type SQL, TransactionRollbackError } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';
import { rowsOf, timeText } from './raw.js';

/**
 * Whether an enrolment's access has not ended: the one condition of every way into a course. It
 * goes by the database's `now()`, the start of the transaction, so a write that began in time
 * lands in time. `enrolment` is the name the query gives `enrolments`.
 */
export const stillOpen = (enrolment: SQL = sql`e`): SQL =>
  sql`(${enrolment}.ends_at is null or ${enrolment}.ends_at > now())`;

/**
 * Whether someone still gives the course to the person: by hand, by a rule or by a learning path.
 * A finished one stays theirs when nobody does any more.
 */
export const stillAssigned = (enrolment: SQL = sql`e`): SQL<boolean> =>
  sql<boolean>`(${enrolment}.by_hand or exists (select 1 from enrolment_rule_matches given
    where given.organisation_id = ${enrolment}.organisation_id
      and given.course_id = ${enrolment}.course_id and given.user_id = ${enrolment}.user_id))`;

/**
 * For a write that is checked first and written after: holds the enrolment to the end of the
 * transaction, so that taking the person out, or changing their end, waits for the write. False
 * when either had happened already. Take it after the attempt's rows, the order of every writer.
 */
export async function holdAccess(tx: Transaction, enrolmentId: SQL): Promise<boolean> {
  const [held] = await rowsOf<{ open: boolean }>(
    tx,
    sql`select e.removed_at is null and ${stillOpen()} as "open"
        from enrolments e where e.id = ${enrolmentId} for no key update`,
  );
  return held?.open ?? false;
}

/**
 * For a write that can only be checked again after it has written: false takes the whole
 * transaction back. Run that transaction through `unlessRefused`.
 */
export async function holdAccessOrRefuse(tx: Transaction, enrolmentId: SQL): Promise<void> {
  if (!(await holdAccess(tx, enrolmentId))) {
    tx.rollback();
  }
}

/** A transaction whose every write is kept, or, taken back by a late refusal, none. */
export async function unlessRefused<T>(
  db: Database,
  write: (tx: Transaction) => Promise<T>,
): Promise<T | undefined> {
  try {
    return await db.transaction(write);
  } catch (error) {
    if (error instanceof TransactionRollbackError) {
      return undefined;
    }
    throw error;
  }
}

export const enrolmentOfAttempt = (attemptId: SQL): SQL =>
  sql`(select enrolment_id from attempts where id = ${attemptId})`;

/** When a person's access ends, and whether it has. */
export interface CourseAccess {
  endsAt?: Date;
  ended?: true;
}

/** As the database answers it. Null without an end. */
export type AccessJson = { endsAt: string; ended: boolean } | null;

export const accessOf = (enrolment: SQL): SQL<AccessJson> => sql<AccessJson>`
  case when ${enrolment}.ends_at is not null then jsonb_build_object(
    'endsAt', ${timeText(sql`${enrolment}.ends_at`)}, 'ended', not ${stillOpen(enrolment)}) end`;

export const toAccess = (access: AccessJson | undefined): CourseAccess =>
  access
    ? { endsAt: new Date(access.endsAt), ...(access.ended ? { ended: true as const } : {}) }
    : {};
