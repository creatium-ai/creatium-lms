import { sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { rowsOf } from '../raw.js';
import { mayAttend, type SessionDateRow } from './rows.js';
import { spokenLesson, spokenTime, tell } from './tell.js';

/** Whoever lost the course, or whose access ended, gives their place on a date to come. */
const dropGone = (tx: Transaction, dateId: string) =>
  tx.execute(sql`delete from session_sign_ups s
    using attempts a, enrolments e, users u
    where s.date_id = ${dateId} and s.mark is null and a.id = s.attempt_id
      and e.id = a.enrolment_id and u.id = e.user_id and not ${mayAttend}`);

/** Free places go to whoever has waited the longest. */
const moveUp = (tx: Transaction, { id, places }: SessionDateRow) =>
  rowsOf<{ userId: string }>(
    tx,
    sql`with up as (
          update session_sign_ups set state = 'going' where id in (
            select s.id from session_sign_ups s
            where s.date_id = ${id} and s.state = 'waiting'
            order by s.signed_up_at, s.id
            limit case when ${places}::int is null then null else greatest(0, ${places}::int - (
              select count(*) from session_sign_ups taken
              where taken.date_id = ${id} and taken.state = 'going')) end)
          returning attempt_id)
        select e.user_id::text as "userId" from up
        join attempts a on a.id = up.attempt_id join enrolments e on e.id = a.enrolment_id`,
  );

/**
 * Brings who is on a date to come in order, and tells those who got a place. The caller holds the
 * date, so a place is given once. Fewer places than people take nobody's place away.
 */
export async function settleDate(
  tx: Transaction,
  date: SessionDateRow,
  lesson: { courseId: string; title: string },
): Promise<void> {
  await dropGone(tx, date.id);
  const up = await moveUp(tx, date);
  await tell(tx, {
    organisationId: date.organisationId,
    courseId: lesson.courseId,
    title: 'You have a place',
    message: `A place opened up in ${spokenLesson(lesson.title)} on ${spokenTime(date)}.`,
    userIds: up.map(({ userId }) => userId),
  });
}
