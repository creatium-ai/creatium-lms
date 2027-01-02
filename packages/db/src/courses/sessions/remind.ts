import { eq, sql } from 'drizzle-orm';
import { isHeldOpen, openOrganisation } from '../../company-access.js';
import { type Transaction } from '../../audit.js';
import { sessionDates } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { rowsOf } from '../raw.js';
import { isOpen } from '../items/opening.js';
import { type DateOf, holdDate, isComing, isShownLesson } from './rows.js';
import { peopleOn, spokenLesson, spokenTime, tell } from './tell.js';

const A_RUN = 100;

/** Whether a start is so near that its people are reminded. */
export const isNear = (startsAt = sql`d.starts_at`) =>
  sql`${startsAt} <= now() + interval '24 hours'`;

/** Not while the lesson is closed for everyone with a place: its author moved its own date. */
const someoneCanOpen = sql`coalesce((select bool_or(${isOpen()}) from session_sign_ups s
  join attempts a on a.id = s.attempt_id join enrolments e on e.id = a.enrolment_id
  where s.date_id = d.id and s.state = 'going'), true)`;

/** Dates of the next day that nobody was reminded of, in courses that are open to learners. */
const dueDates = (db: Database, dateId?: string) =>
  rowsOf<DateOf>(
    db,
    sql`select d.id::text as "dateId", d.organisation_id::text as "organisationId",
               i.course_id::text as "courseId"
        from session_dates d
        join course_items i on i.id = d.item_id
        join courses c on c.id = i.course_id
        where ${isComing()} and ${isNear()} and d.reminded_at is null and ${isShownLesson}
          and ${someoneCanOpen} and ${openOrganisation(sql`d.organisation_id`)}
          ${dateId === undefined ? sql`` : sql`and d.id = ${dateId}`}
        order by d.starts_at, d.id limit ${A_RUN}`,
  );

/** The date is held and looked at again, so of two servers only one reminds. */
async function remindOf(tx: Transaction, of: DateOf): Promise<number> {
  const held = (await isHeldOpen(tx, of.organisationId)) && (await holdDate(tx, of));
  if (!held || (await dueDates(tx, of.dateId)).length === 0) {
    return 0;
  }
  await tx
    .update(sessionDates)
    .set({ remindedAt: sql`now()` })
    .where(eq(sessionDates.id, of.dateId));
  await tell(tx, {
    organisationId: of.organisationId,
    courseId: of.courseId,
    title: 'Your session is soon',
    message: `${spokenLesson(held.lesson.title)} starts on ${spokenTime(held.date)}.`,
    userIds: await peopleOn(tx, of.dateId, 'going', true),
  });
  return 1;
}

const rethrow = (error: unknown): void => {
  throw error;
};

/** Reminds everyone with a place, once, from a day before the start. Answers of how many dates. */
export async function remindOfSessions(db: Database, onFailure = rethrow): Promise<number> {
  let reminded = 0;
  for (const of of await dueDates(db)) {
    try {
      reminded += await db.transaction((tx) => remindOf(tx, of));
    } catch (error) {
      onFailure(error);
    }
  }
  return reminded;
}
