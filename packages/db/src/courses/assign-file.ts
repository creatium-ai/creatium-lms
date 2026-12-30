import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { dueAtOfEnrolment, pathDayOfEnrolment } from './due.js';
import { notDeleted } from './not-deleted.js';
import { rowsOf, timeText } from './raw.js';

export interface CourseName {
  id: string;
  title: string;
  published: boolean;
}

/** Every course of the company by name, to find those a file names. */
export const listCourseNames = (
  db: Database | Transaction,
  organisationId: string,
): Promise<CourseName[]> =>
  db
    .select({ id: courses.id, title: courses.title, published: courses.published })
    .from(courses)
    .where(and(eq(courses.organisationId, organisationId), notDeleted));

export interface PersonAndCourse {
  userId: string;
  courseId: string;
}

/** An enrolment as a file of assignments looks at it, whether it stands or was taken away. */
export interface HeldCourse extends PersonAndCourse {
  removed: boolean;
  byHand: boolean;
  completed: boolean;
  dueAt: Date | null;
  /**
   * The earliest due date of the rules and learning paths that give it to them. Looked for only where
   * the course is not theirs by hand.
   */
  givenDueAt: Date | null;
  endsAt: Date | null;
  /**
   * The record of the last time somebody took it away from them by hand. Looked for only where the
   * course is not theirs by hand: there it tells a later removal from the one before it.
   */
  lastRemoval: string | null;
}

type Times = 'dueAt' | 'givenDueAt' | 'endsAt';

const GIVEN_DUE = sql`least(${dueAtOfEnrolment}, (${pathDayOfEnrolment})::timestamptz)`;

// By its id: two removals can have the same `removed_at`, that of a completion later that day.
// Each person's records are read once, and not again for every course of theirs in the file.
const lastRemovals = (organisationId: string): SQL => sql`
  select distinct on (removal.target_id, removal.details ->> 'courseId')
    removal.target_id as user_id, removal.details ->> 'courseId' as course_id, removal.id::text as id
  from audit_events removal
  where removal.organisation_id = ${organisationId}
    and removal.target_type = 'person' and removal.action = 'enrolment.removed'
    and removal.target_id in (select user_id from asked)
  order by removal.target_id, removal.details ->> 'courseId',
    removal.created_at desc, removal.id desc`;

type HeldRow = Omit<HeldCourse, Times> & Record<Times, string | null>;
const at = (time: string | null): Date | null => (time === null ? null : new Date(time));

/** Those of these people and courses that have an enrolment. Two parameters, however many. */
export async function heldAmong(
  db: Database | Transaction,
  organisationId: string,
  asked: readonly PersonAndCourse[],
): Promise<HeldCourse[]> {
  const people = sql.param(asked.map(({ userId }) => userId));
  const theirs = sql.param(asked.map(({ courseId }) => courseId));
  const rows = await rowsOf<HeldRow>(
    db,
    sql`with asked as (
          select * from unnest(${people}::uuid[], ${theirs}::uuid[]) as pair (user_id, course_id)
        ), removals as (${lastRemovals(organisationId)})
        select enrolments.user_id::text as "userId", enrolments.course_id::text as "courseId",
          enrolments.removed_at is not null as "removed", enrolments.by_hand as "byHand",
          enrolments.completed_at is not null as "completed",
          ${timeText(sql`enrolments.due_at`)} as "dueAt",
          case when not enrolments.by_hand then ${timeText(GIVEN_DUE)} end as "givenDueAt",
          ${timeText(sql`enrolments.ends_at`)} as "endsAt",
          case when enrolments.removed_at is not null or not enrolments.by_hand
            then removals.id end as "lastRemoval"
        from asked
        join enrolments on enrolments.user_id = asked.user_id
          and enrolments.course_id = asked.course_id
        left join removals on removals.user_id = enrolments.user_id
          and removals.course_id = enrolments.course_id::text
        where enrolments.organisation_id = ${organisationId}`,
  );
  return rows.map((row) => ({
    ...{ ...row, dueAt: at(row.dueAt) },
    ...{ givenDueAt: at(row.givenDueAt), endsAt: at(row.endsAt) },
  }));
}

/** The time a change made now is held against: the database's own. */
export async function databaseNow(db: Database | Transaction): Promise<Date> {
  const [{ now }] = await rowsOf<{ now: string }>(db, sql`select ${timeText(sql`now()`)} as "now"`);
  return new Date(now);
}
