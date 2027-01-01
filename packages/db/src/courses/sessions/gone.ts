import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { courseItems, sessionDates } from '../../schema.js';
import { rowsOf } from '../raw.js';
import { recordDate } from './dates-log.js';
import { type DateOf, holdDate, isComing } from './rows.js';
import { settleDate } from './settle.js';
import { peopleOn, spokenLesson, spokenTime, tell } from './tell.js';

interface InCourse {
  organisationId: string;
  courseId: string;
}

/**
 * Cancels the dates to come of lessons that were just taken out of a course, and tells everyone who
 * has a place or waits. They stay canceled when the lesson comes back, because people were told.
 */
export async function cancelDatesOf(
  tx: Transaction,
  actor: AuditActor,
  { organisationId, courseId }: InCourse,
  itemIds: readonly string[],
): Promise<void> {
  if (itemIds.length === 0) {
    return;
  }
  const coming = await tx
    .select({ date: sessionDates, title: courseItems.title })
    .from(sessionDates)
    .innerJoin(courseItems, eq(courseItems.id, sessionDates.itemId))
    .where(
      and(
        eq(courseItems.courseId, courseId),
        inArray(courseItems.id, [...itemIds]),
        isComing(sql`session_dates`),
      ),
    )
    .orderBy(asc(sessionDates.id))
    .for('no key update', { of: sessionDates });
  for (const { date, title } of coming) {
    await tx
      .update(sessionDates)
      .set({ canceledAt: sql`now()`, revision: date.revision + 1 })
      .where(eq(sessionDates.id, date.id));
    await recordDate(tx, actor, 'canceled', { courseId, ...date });
    await tell(tx, {
      organisationId,
      courseId,
      title: 'Your session is canceled',
      message: `${spokenLesson(title)} on ${spokenTime(date)} is canceled, because the lesson was taken out of the course.`,
      userIds: await peopleOn(tx, date.id),
    });
  }
}

/** The dates to come that somebody is on in the round of a course that a renewal sets aside. */
const datesOfRound = (tx: Transaction, enrolmentId: string) =>
  rowsOf<Pick<DateOf, 'dateId'>>(
    tx,
    sql`select d.id::text as "dateId" from session_dates d
        where ${isComing()} and d.id in (
          select s.date_id from session_sign_ups s join attempts a on a.id = s.attempt_id
          where a.enrolment_id = ${enrolmentId} and a.number < 0 and s.mark is null)
        order by d.id`,
  );

/**
 * Passes on the places of somebody who has just begun a course again, and tells them, so that they
 * choose a date once more. The caller has set the round aside and holds the enrolment.
 */
export async function giveUpRound(
  tx: Transaction,
  { enrolmentId, userId, ...course }: InCourse & { enrolmentId: string; userId: string },
): Promise<void> {
  for (const { dateId } of await datesOfRound(tx, enrolmentId)) {
    const held = await holdDate(tx, { ...course, dateId });
    if (held?.coming) {
      const { title } = held.lesson;
      await settleDate(tx, held.date, { courseId: course.courseId, title });
      await tell(tx, {
        ...course,
        title: 'Choose your session again',
        message: `You began the course again, so you are no longer signed up for ${spokenLesson(title)} on ${spokenTime(held.date)}. Open the course to choose a date.`,
        userIds: [userId],
      });
    }
  }
}
