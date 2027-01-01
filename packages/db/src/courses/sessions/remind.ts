import { eq, sql } from 'drizzle-orm';
import { isHeldOpen, openOrganisation } from '../../company-access.js';
import { type Transaction } from '../../audit.js';
import { sessionDates } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { isShown } from '../items/shown.js';
import { rowsOf } from '../raw.js';
import { type DateOf, holdDate, isComing } from './rows.js';
import { peopleOn, spokenLesson, spokenTime, tell } from './tell.js';

const A_RUN = 100;

/** Whether a start is so near that its people are reminded. */
export const isNear = (startsAt = sql`d.starts_at`) =>
  sql`${startsAt} <= now() + interval '24 hours'`;

/** Dates of the next day that nobody was reminded of, in courses that are open to learners. */
const dueDates = (db: Database, dateId?: string) =>
  rowsOf<DateOf>(
    db,
    sql`select d.id::text as "dateId", d.organisation_id::text as "organisationId",
               i.course_id::text as "courseId"
        from session_dates d
        join course_items i on i.id = d.item_id
        join courses c on c.id = i.course_id and c.deleted_at is null and c.published
        where ${isComing()} and ${isNear()} and d.reminded_at is null and ${isShown()}
          and ${openOrganisation(sql`d.organisation_id`)}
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
    userIds: await peopleOn(tx, of.dateId, 'going'),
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
