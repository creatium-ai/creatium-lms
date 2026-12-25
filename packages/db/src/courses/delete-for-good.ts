import { and, asc, eq, notExists, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { courses, enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';
import { type CourseDeleteResult, wasEnrolledIn } from './delete.js';
import { isDeleted } from './not-deleted.js';
import { A_RUN, oneByOne, type OnFailed } from './one-by-one.js';
import { holdDeleted } from './restore.js';

/** How many days a deleted course can be brought back. */
export const DELETED_COURSE_DAYS = 30;

/** The one way a course goes for good. Its files follow: the sweeps find that nothing names them. */
async function removeHeld(
  tx: Transaction,
  actor: AuditActor,
  { id, title: name }: CourseRow,
): Promise<CourseDeleteResult> {
  // A server from before this can enrol someone in a deleted course.
  if (await wasEnrolledIn(tx, id)) {
    return 'has_enrolments';
  }
  await tx.delete(courses).where(eq(courses.id, id));
  const details = { name };
  await recordAudit(tx, actor, { action: 'course.deleted_for_good', targetId: id, details });
  return 'deleted';
}

/** Deletes a deleted course now, without waiting for the month to pass. */
export const deleteCourseForGood = (
  db: Database,
  actor: AuditActor,
  id: string,
): Promise<CourseDeleteResult> =>
  db.transaction(async (tx) => {
    const course = await holdDeleted(tx, actor.organisationId, id);
    return course ? removeHeld(tx, actor, course) : 'not_found';
  });

const oldOnes = (db: Database, limit: number) =>
  db
    .select({ courseId: courses.id, organisationId: courses.organisationId })
    .from(courses)
    .where(
      and(
        isDeleted,
        sql`${courses.deletedAt} < now() - make_interval(days => ${DELETED_COURSE_DAYS})`,
        openOrganisation(courses.organisationId),
        notExists(
          db
            .select({ id: enrolments.id })
            .from(enrolments)
            .where(eq(enrolments.courseId, courses.id)),
        ),
      ),
    )
    .orderBy(asc(courses.deletedAt), asc(courses.id))
    .limit(limit);

export interface OldCourse {
  courseId: string;
  organisationId: string;
}

/**
 * Deletes what was deleted a month ago for good, each course in a transaction of its own: one that
 * fails is told to `onFailed` and does not stop the others. Safe on several servers at once, as one
 * that another holds is passed over. Answers how many went.
 */
export async function deleteOldCourses(
  db: Database,
  onFailed: OnFailed<OldCourse>,
  limit = A_RUN,
): Promise<number> {
  const remove = ({ courseId, organisationId }: OldCourse) =>
    db.transaction(async (tx) => {
      const course = await holdDeleted(tx, organisationId, courseId, { skipLocked: true });
      // Nobody did it, so the audit log names nobody.
      const nobody = { organisationId, id: null, requestId: null };
      return course !== undefined && (await removeHeld(tx, nobody, course)) === 'deleted';
    });
  return oneByOne(await oldOnes(db, limit), remove, onFailed);
}
