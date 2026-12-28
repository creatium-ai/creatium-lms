import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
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
  dueAt: Date | null;
  endsAt: Date | null;
}

type HeldRow = Omit<HeldCourse, 'dueAt' | 'endsAt'> & Record<'dueAt' | 'endsAt', string | null>;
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
    sql`select e.user_id::text as "userId", e.course_id::text as "courseId",
          e.removed_at is not null as "removed", e.by_hand as "byHand",
          ${timeText(sql`e.due_at`)} as "dueAt", ${timeText(sql`e.ends_at`)} as "endsAt"
        from unnest(${people}::uuid[], ${theirs}::uuid[]) as asked (user_id, course_id)
        join enrolments e on e.user_id = asked.user_id and e.course_id = asked.course_id
        where e.organisation_id = ${organisationId}`,
  );
  return rows.map((row) => ({ ...row, dueAt: at(row.dueAt), endsAt: at(row.endsAt) }));
}

/** The time a change made now is held against: the database's own. */
export async function databaseNow(db: Database | Transaction): Promise<Date> {
  const [{ now }] = await rowsOf<{ now: string }>(db, sql`select ${timeText(sql`now()`)} as "now"`);
  return new Date(now);
}
