import { and, asc, eq, inArray, notExists, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import { courseItems, courses, enrolments, lessonFiles, lessonPages } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';
import { type CourseDeleteResult, wasEnrolledIn } from './delete.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { isDeleted } from './not-deleted.js';
import { timeText } from './raw.js';
import { holdDeleted } from './restore.js';

/** How many days a deleted course can be brought back. */
export const DELETED_COURSE_DAYS = 30;
// In hours: a day is 23 or 25 of them when the clocks change where the database is.
const KEPT_HOURS = DELETED_COURSE_DAYS * 24;
/** At most this many go in one run. What is left waits for the next one. */
const A_RUN = 500;

/**
 * Held in the order in which a save holds them, and after the pages, so that neither waits for the
 * other.
 */
async function hideFilesOf(tx: Transaction, courseId: string): Promise<void> {
  const itsFiles = tx
    .select({ id: courseItems.fileId })
    .from(courseItems)
    .where(eq(courseItems.courseId, courseId));
  const held = await tx
    .select({ id: lessonFiles.id })
    .from(lessonFiles)
    .where(inArray(lessonFiles.id, itsFiles))
    .orderBy(asc(lessonFiles.id))
    .for('no key update');
  const ids = held.map(({ id }) => id);
  await tx
    .update(lessonFiles)
    .set({ courseGoneAt: sql`now()` })
    .where(inArray(lessonFiles.id, ids));
}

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
  const itsPages = tx
    .select({ id: courseItems.pageId })
    .from(courseItems)
    .where(eq(courseItems.courseId, id));
  await tx
    .update(lessonPages)
    .set({ courseGoneAt: sql`now()` })
    .where(inArray(lessonPages.id, itsPages));
  await hideFilesOf(tx, id);
  await tx.delete(courses).where(eq(courses.id, id));
  const details = { name };
  await recordAudit(tx, actor, { action: 'course.deleted_for_good', targetId: id, details });
  return 'deleted';
}

/** `deleted_again`: it came back since the deletion that was seen, and what is there now is newer. */
export type ForGoodResult = CourseDeleteResult | 'deleted_again';

/**
 * Deletes a deleted course now, without waiting for the month to pass. `deletion` is the one the
 * caller saw in the list: what somebody restored, changed and deleted again was never seen.
 */
export const deleteCourseForGood = (
  db: Database,
  actor: AuditActor,
  id: string,
  deletion: string,
): Promise<ForGoodResult> =>
  db.transaction(async (tx) => {
    const course = await holdDeleted(tx, actor.organisationId, id);
    if (!course) {
      return 'not_found';
    }
    return course.deletion === deletion ? removeHeld(tx, actor, course) : 'deleted_again';
  });

/** What the clean-up may take. It is asked for the list, and again for each course once held. */
const isOld = (db: Database | Transaction) =>
  and(
    isDeleted,
    sql`${courses.deletedAt} < now() - make_interval(hours => ${KEPT_HOURS})`,
    openOrganisation(courses.organisationId),
    notExists(
      db.select({ id: enrolments.id }).from(enrolments).where(eq(enrolments.courseId, courses.id)),
    ),
  );

const isAfter = ({ at, id }: EnrolmentKey) =>
  sql`(${courses.deletedAt}, ${courses.id}) > (${at}::timestamptz, ${id}::uuid)`;

function oldOnes(db: Database, limit: number, after?: EnrolmentKey) {
  const { id, organisationId, deletedAt } = courses;
  return db
    .select({ id, organisationId, at: timeText(sql`${deletedAt}`) })
    .from(courses)
    .where(and(isOld(db), after && isAfter(after)))
    .orderBy(asc(deletedAt), asc(id))
    .limit(limit);
}

/** All of them, the oldest first. One that stays is passed, so it keeps nobody behind it waiting. */
async function* allOld(db: Database, batch: number) {
  let found: Awaited<ReturnType<typeof oldOnes>> = [];
  do {
    found = await oldOnes(db, batch, found.at(-1));
    yield* found;
  } while (found.length === batch);
}

export interface OldCourse {
  courseId: string;
  organisationId: string;
}

/**
 * One of the list, if the clean-up may still take it: it can be back since, or deleted anew. A lock
 * on the course says nothing of its company, so the company is held first and stays open to the end.
 */
async function holdOld(tx: Transaction, { courseId, organisationId }: OldCourse) {
  if (!(await isHeldOpen(tx, organisationId))) {
    return undefined;
  }
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), isOld(tx)))
    .for('update', { skipLocked: true });
  return course as CourseRow | undefined;
}

/**
 * Deletes what was deleted a month ago for good, each course in a transaction of its own: one that
 * fails is told to `onFailed` and does not stop the others. Safe on several servers at once, as one
 * that another holds is passed over. Answers how many went.
 */
export async function deleteOldCourses(
  db: Database,
  onFailed: (course: OldCourse, error: unknown) => void,
  limit = A_RUN,
): Promise<number> {
  let deleted = 0;
  for await (const { id, organisationId } of allOld(db, limit)) {
    try {
      // Nobody did it, so the audit log names nobody.
      const nobody = { organisationId, id: null, requestId: null };
      const result = await db.transaction(async (tx) => {
        const course = await holdOld(tx, { courseId: id, organisationId });
        return course && removeHeld(tx, nobody, course);
      });
      deleted += result === 'deleted' ? 1 : 0;
    } catch (error) {
      onFailed({ courseId: id, organisationId }, error);
    }
    if (deleted === limit) {
      break;
    }
  }
  return deleted;
}
