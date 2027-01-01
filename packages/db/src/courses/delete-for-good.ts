import { and, asc, eq, inArray, notExists, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import { pagesAreGone } from '../lesson-pages/gone.js';
import { courseItems, courses, courseWikis, enrolments, lessonFiles } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';
import { type CourseDeleteResult, wasEnrolledIn } from './delete.js';
import { type EnrolmentKey } from './enrolment-page.js';
import { daysAgo } from './kept-days.js';
import { isDeleted } from './not-deleted.js';
import { A_RUN, allOf, isAfter, oneByOne, type OnFailed } from './one-by-one.js';
import { timeText } from './raw.js';
import { holdDeleted } from './restore.js';

/** How many days a deleted course can be brought back. */
export const DELETED_COURSE_DAYS = 30;

/**
 * Held in the order in which a save holds them, and after the pages, so that neither waits for the
 * other.
 */
async function hideFilesOf(tx: Transaction, courseId: string): Promise<void> {
  const { fileId, moreFileIds } = courseItems;
  const itsFiles = tx
    .select({ id: sql<string>`unnest(array_append(${moreFileIds}, ${fileId}))`.as('id') })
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
  await pagesAreGone(tx, itsPages);
  const itsWiki = tx
    .select({ id: courseWikis.pageId })
    .from(courseWikis)
    .where(eq(courseWikis.courseId, id));
  await pagesAreGone(tx, itsWiki);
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
    sql`${courses.deletedAt} < ${daysAgo(DELETED_COURSE_DAYS)}`,
    openOrganisation(courses.organisationId),
    notExists(
      db.select({ id: enrolments.id }).from(enrolments).where(eq(enrolments.courseId, courses.id)),
    ),
  );

function oldOnes(db: Database, limit: number, after?: EnrolmentKey) {
  const { id, organisationId, deletedAt } = courses;
  return db
    .select({ one: { courseId: id, organisationId }, id, at: timeText(sql`${deletedAt}`) })
    .from(courses)
    .where(and(isOld(db), isAfter(deletedAt, id, after)))
    .orderBy(asc(deletedAt), asc(id))
    .limit(limit);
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
  onFailed: OnFailed<OldCourse>,
  limit = A_RUN,
): Promise<number> {
  const remove = ({ courseId, organisationId }: OldCourse) =>
    db.transaction(async (tx) => {
      const course = await holdOld(tx, { courseId, organisationId });
      // Nobody did it, so the audit log names nobody.
      const nobody = { organisationId, id: null, requestId: null };
      return course !== undefined && (await removeHeld(tx, nobody, course)) === 'deleted';
    });
  const all = allOf((batch, after) => oldOnes(db, batch, after), limit);
  return oneByOne(all, remove, onFailed, limit);
}
