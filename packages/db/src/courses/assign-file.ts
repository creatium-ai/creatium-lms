import { and, eq, sql } from 'drizzle-orm';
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
const LAST_REMOVAL = sql`(
  select removal.id::text from audit_events removal
  where removal.organisation_id = enrolments.organisation_id
    and removal.target_type = 'person' and removal.target_id = enrolments.user_id
    and removal.action = 'enrolment.removed'
    and removal.details ->> 'courseId' = enrolments.course_id::text
  order by removal.created_at desc, removal.id desc
  limit 1)`;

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
    sql`select enrolments.user_id::text as "userId", enrolments.course_id::text as "courseId",
          enrolments.removed_at is not null as "removed", enrolments.by_hand as "byHand",
          enrolments.completed_at is not null as "completed",
          ${timeText(sql`enrolments.due_at`)} as "dueAt",
          case when not enrolments.by_hand then ${timeText(GIVEN_DUE)} end as "givenDueAt",
          ${timeText(sql`enrolments.ends_at`)} as "endsAt",
          case when enrolments.removed_at is not null or not enrolments.by_hand
            then ${LAST_REMOVAL} end as "lastRemoval"
        from unnest(${people}::uuid[], ${theirs}::uuid[]) as asked (user_id, course_id)
        join enrolments on enrolments.user_id = asked.user_id
          and enrolments.course_id = asked.course_id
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
