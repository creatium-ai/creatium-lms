import { sql } from 'drizzle-orm';
import { isHeldOpen, openOrganisation } from '../../company-access.js';
import { type Database } from '../../sign-in.js';
import { rowsOf } from '../raw.js';
import { type DateOf, holdDate, isComing, isOpenLesson, isOver } from './rows.js';
import { settleDate } from './settle.js';

const A_RUN = 100;

/**
 * Dates to come with a sign-up on them that is over, or a free place and someone waiting. While
 * nobody who waits can open the lesson, a free place stays free.
 */
const unsettled = (db: Database) =>
  rowsOf<DateOf>(
    db,
    sql`select d.id::text as "dateId", d.organisation_id::text as "organisationId",
               i.course_id::text as "courseId"
        from session_dates d
        join course_items i on i.id = d.item_id and i.removed_at is null
        join courses c on c.id = i.course_id and c.deleted_at is null
        where ${isComing()} and ${openOrganisation(sql`d.organisation_id`)} and (
          exists (select 1 from session_sign_ups s
            join attempts a on a.id = s.attempt_id
            join enrolments e on e.id = a.enrolment_id
            join users u on u.id = e.user_id
            where s.date_id = d.id and ${isOver})
          or (exists (select 1 from session_sign_ups s
              join attempts a on a.id = s.attempt_id
              join enrolments e on e.id = a.enrolment_id
              where s.date_id = d.id and s.state = 'waiting' and ${isOpenLesson})
            and (d.places is null or d.places > (select count(*) from session_sign_ups s
              where s.date_id = d.id and s.state = 'going'))))
        order by d.starts_at, d.id limit ${A_RUN}`,
  );

const rethrow = (error: unknown): void => {
  throw error;
};

/**
 * Gives the places of people who lost a course to those who wait: nothing else looks at the dates
 * when somebody is taken out, or when their access ends. Answers how many dates it put in order.
 */
export async function settleSessions(db: Database, onFailure = rethrow): Promise<number> {
  let settled = 0;
  for (const of of await unsettled(db)) {
    try {
      settled += await db.transaction(async (tx) => {
        const held = (await isHeldOpen(tx, of.organisationId)) && (await holdDate(tx, of));
        if (!held || !held.coming) {
          return 0;
        }
        await settleDate(tx, held.date, { courseId: of.courseId, title: held.lesson.title });
        return 1;
      });
    } catch (error) {
      onFailure(error);
    }
  }
  return settled;
}
