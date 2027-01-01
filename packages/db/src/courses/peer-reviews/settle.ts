import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { enrolmentOfAttempt } from '../access.js';
import { saveContentResult } from '../content-result.js';
import { type LearningEvent } from '../events.js';
import { type Corrected, settle } from '../grade-corrections/settle.js';
import { holdAttempt } from '../items/total.js';
import { rowsOf } from '../raw.js';
import { STANDS } from './taking.js';

const MOST_POINTS = 5;

/**
 * Writes down whether a work has all its reviews, and their points in percent. Once a trainer
 * accepted it, the points of those that came count too. Nothing where a trainer reviews.
 */
export async function countReviews(tx: Transaction, handInId: string): Promise<void> {
  await tx.execute(sql`
    with sent as (
      select count(*) as "count", (
        select round(avg((one ->> 'points')::numeric) * 100 / ${MOST_POINTS})::int
        from peer_reviews p, jsonb_array_elements(p.answers) as one
        where p.hand_in_id = ${handInId} and ${STANDS}) as score
      from peer_reviews p
      where p.hand_in_id = ${handInId} and p.sent_at is not null and ${STANDS}
    )
    update hand_ins h set
      peers_done_at = case when sent."count" >= (i.peer_review ->> 'reviews')::int
        then coalesce(h.peers_done_at, now()) end,
      peer_score = case when h.decision = 'accept'
        or sent."count" >= (i.peer_review ->> 'reviews')::int then sent.score end
    from sent, attempts a, course_items i
    where h.id = ${handInId} and h.number = 1 and a.id = h.attempt_id
      and i.id = coalesce(a.item_id, a.past_item_id) and i.peer_review is not null`);
}

/** Holds the attempts of several people in one order, so that two who do this never block each other. */
export async function holdAttempts(tx: Transaction, attemptIds: readonly string[]): Promise<void> {
  const ordered = await rowsOf<{ id: string }>(
    tx,
    sql`select id::text as "id" from attempts
        where id in (${sql.join(
          attemptIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
        order by enrolment_id`,
  );
  for (const { id } of ordered) {
    await holdAttempt(tx, sql`${id}::uuid`);
    await tx.execute(sql`select 1 from enrolments
      where id = ${enrolmentOfAttempt(sql`${id}::uuid`)} for no key update`);
  }
}

/**
 * Completes the lesson of someone whose work has its reviews and who gave theirs. Not once a
 * trainer asked for changes: then the trainer decides. The caller holds the attempt.
 */
export async function completeIfDone(tx: Transaction, attemptId: string): Promise<LearningEvent[]> {
  const [found] = await rowsOf<{ done: boolean }>(
    tx,
    sql`select (
          select count(*) from peer_reviews p
          where p.reviewer_attempt_id = a.id and p.sent_at is not null and ${STANDS}
        ) >= (i.peer_review ->> 'reviews')::int as "done"
        from attempts a
        join course_items i on i.id = a.item_id and i.peer_review is not null
        join hand_ins h on h.attempt_id = a.id and h.number = 1
        where a.id = ${attemptId} and a.completed_at is null
          and h.decision is null and h.peers_done_at is not null`,
  );
  if (!found?.done) {
    return [];
  }
  const said = { completed: true, progress: null, totalTimeSeconds: 0 };
  return (await saveContentResult(tx, attemptId, said))?.events ?? [];
}

/**
 * Looks at the course grade of who handed this work in again: a review that comes, or goes, after
 * the lesson was done can take it to the pass grade. The caller holds the attempt.
 */
export async function gradeAgain(
  tx: Transaction,
  course: { organisationId: string; courseId: string },
  attemptId: string,
): Promise<LearningEvent[]> {
  const people = await rowsOf<Corrected>(
    tx,
    sql`select e.id::text as "enrolmentId", e.user_id::text as "userId"
        from attempts a join enrolments e on e.id = a.enrolment_id
        where a.id = ${attemptId} and a.item_id is not null`,
  );
  return settle(tx, course, people);
}
