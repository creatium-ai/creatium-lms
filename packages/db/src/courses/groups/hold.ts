import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { constraintOf, retryOnDeadlock, SQLSTATE, sqlStateOf } from '../../groups/failures.js';
import { courses } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';
import { CourseGroupsRefused } from './refused.js';

/** The names of one course are told apart without capitals, as those of the company's groups are. */
const NAMES: readonly unknown[] = ['course_groups_name', 'course_group_sets_name'];

/** The most groups, and the most sets, of one course. */
export const MAX_COURSE_GROUPS = 100;

/** One course of one company, whose groups nobody else changes until the transaction ends. */
export interface HeldCourse {
  tx: Transaction;
  actor: AuditActor;
  courseId: string;
}

function nameTaken(error: unknown): never {
  throw sqlStateOf(error) === SQLSTATE.unique && NAMES.includes(constraintOf(error))
    ? new CourseGroupsRefused('name_taken')
    : error;
}

/**
 * Runs one change to the groups of a course: all of it, or nothing. Changes of one course go one
 * after another, so no two of them together pass a limit.
 */
export const changeGroups = <T>(
  db: Database,
  actor: AuditActor,
  courseId: string,
  change: (held: HeldCourse) => Promise<T>,
): Promise<T> =>
  retryOnDeadlock(() =>
    db.transaction(async (tx) => {
      await holdOpenCompany(tx, actor.organisationId, 'share');
      const [course] = await tx
        .select({ id: courses.id })
        .from(courses)
        .where(
          and(
            eq(courses.id, courseId),
            eq(courses.organisationId, actor.organisationId),
            notDeleted,
          ),
        )
        .for('no key update');
      if (!course) {
        throw new CourseGroupsRefused('no_course');
      }
      return change({ tx, actor, courseId });
    }),
  ).catch(nameTaken);

/** Refuses what would make more than a course can have. */
export async function requireRoom(
  { tx, courseId }: HeldCourse,
  table: 'course_groups' | 'course_group_sets',
  adding: number,
): Promise<void> {
  const { rows } = (await tx.execute(
    sql`select count(*)::int as here from ${sql.identifier(table)} where course_id = ${courseId}`,
  )) as unknown as { rows: { here: number }[] };
  if (rows[0].here + adding > MAX_COURSE_GROUPS) {
    throw new CourseGroupsRefused('too_many');
  }
}
