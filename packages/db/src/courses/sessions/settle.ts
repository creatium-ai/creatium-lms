import { and, asc, inArray, ne, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { sessionDates, sessionSignUps } from '../../schema.js';
import { rowsOf } from '../raw.js';
import { isComing, isOpenLesson, isOver, type SessionDateRow } from './rows.js';
import { spokenLesson, spokenTime, tell } from './tell.js';

/** Whoever lost the course, or has the date they waited for, gives their place on a date to come. */
const dropOver = (tx: Transaction, dateId: string) =>
  tx.execute(sql`delete from session_sign_ups s
    using attempts a, enrolments e, users u
    where s.date_id = ${dateId} and a.id = s.attempt_id
      and e.id = a.enrolment_id and u.id = e.user_id and ${isOver}`);

interface MovedUp {
  userId: string;
  attemptId: string;
  /** They had a place on another date to come, which this one takes the place of. */
  hadPlace: boolean;
}

/** Free places go to whoever has waited the longest and can open the lesson now. */
const moveUp = (tx: Transaction, { id, places }: SessionDateRow) =>
  rowsOf<MovedUp>(
    tx,
    sql`with up as (
          update session_sign_ups set state = 'going' where id in (
            select s.id from session_sign_ups s
            join attempts a on a.id = s.attempt_id join enrolments e on e.id = a.enrolment_id
            where s.date_id = ${id} and s.state = 'waiting' and exists (
              select 1 from session_dates d join course_items i on i.id = d.item_id
              join courses c on c.id = i.course_id where d.id = ${id} and ${isOpenLesson})
            order by s.signed_up_at, s.id
            limit case when ${places}::int is null then null else greatest(0, ${places}::int - (
              select count(*) from session_sign_ups taken
              where taken.date_id = ${id} and taken.state = 'going')) end)
          returning attempt_id)
        select e.user_id::text as "userId", a.id::text as "attemptId",
          exists (select 1 from session_sign_ups had join session_dates d on d.id = had.date_id
            where had.attempt_id = a.id and had.date_id <> ${id} and had.state = 'going'
              and had.mark is null and ${isComing()}) as "hadPlace"
        from up join attempts a on a.id = up.attempt_id join enrolments e on e.id = a.enrolment_id`,
  );

/**
 * The dates these people kept a place on until now, held. One that somebody else holds is passed
 * over, because waiting for it here could block both. The sweep puts that one in order.
 */
async function datesLeft(
  tx: Transaction,
  up: readonly MovedUp[],
  dateId: string,
): Promise<SessionDateRow[]> {
  const attemptIds = up.filter(({ hadPlace }) => hadPlace).map(({ attemptId }) => attemptId);
  if (attemptIds.length === 0) {
    return [];
  }
  const theirs = tx
    .select({ id: sessionSignUps.dateId })
    .from(sessionSignUps)
    .where(inArray(sessionSignUps.attemptId, attemptIds));
  return tx
    .select()
    .from(sessionDates)
    .where(
      and(
        inArray(sessionDates.id, theirs),
        ne(sessionDates.id, dateId),
        isComing(sql`session_dates`),
      ),
    )
    .orderBy(asc(sessionDates.id))
    .for('no key update', { skipLocked: true });
}

interface Lesson {
  courseId: string;
  title: string;
}

async function tellOfPlace(
  tx: Transaction,
  date: SessionDateRow,
  lesson: Lesson,
  up: readonly MovedUp[],
): Promise<void> {
  const place = `A place opened up in ${spokenLesson(lesson.title)} on ${spokenTime(date)}`;
  const news = [
    { hadPlace: false, message: `${place}.` },
    { hadPlace: true, message: `${place}. It is yours now, in place of your other date.` },
  ];
  for (const { hadPlace, message } of news) {
    await tell(tx, {
      organisationId: date.organisationId,
      courseId: lesson.courseId,
      title: 'You have a place',
      message,
      userIds: up.filter((one) => one.hadPlace === hadPlace).map(({ userId }) => userId),
    });
  }
}

/**
 * Brings who is on a date to come in order, and tells those who got a place. The caller holds the
 * date, so a place is given once. Fewer places than people take nobody's place away. Whoever kept a
 * place on another date of the lesson while they waited gives that up, so that date comes next.
 */
export async function settleDate(
  tx: Transaction,
  date: SessionDateRow,
  lesson: Lesson,
): Promise<void> {
  const dates = [date];
  // Grows while it is read. It ends, because only someone who waited brings another date in.
  for (const next of dates) {
    await dropOver(tx, next.id);
    const up = await moveUp(tx, next);
    await tellOfPlace(tx, next, lesson, up);
    dates.push(...(await datesLeft(tx, up, next.id)));
  }
}
