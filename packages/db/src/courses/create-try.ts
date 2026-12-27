import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { idOfTry, recordOfTry } from '../made-by-try.js';
import { courses, videos } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changeCourse } from './authoring.js';
import { holdCategories } from './category-lock.js';
import { recordChange } from './change-records.js';
import { type CourseRow } from './content-values.js';
import { insertCourse, type NewCourse } from './insert.js';
import { notDeleted } from './not-deleted.js';

/**
 * `isNew` is false for a try sent again. `deleted`: the course of this key was made, and deleted
 * since. Undefined: the content names a tool that is not there.
 */
export type CourseTryResult = { course: CourseRow; isNew: boolean } | 'deleted' | undefined;

/** Whether the course is past what a try may still write: what was made of it since holds. */
async function isTakenOver(
  tx: Transaction,
  actor: AuditActor,
  course: CourseRow,
  sent: NewCourse,
): Promise<boolean> {
  if (course.hasModules || (course.kind !== null && !sent.content)) {
    return true;
  }
  const [upload] = await tx
    .select({ id: videos.id })
    .from(videos)
    .where(eq(videos.courseId, course.id))
    .limit(1);
  return upload !== undefined || (await recordOfTry(tx, actor, 'course', course.id)).others;
}

/** The try as a change. What it leaves out is what a new course has, but for its picture. */
const changesOfTry = ({ content, ...sent }: NewCourse) => ({
  ...sent,
  objectives: sent.objectives ?? [],
  category: sent.category ?? null,
  inOrder: sent.inOrder ?? false,
  ...(content && { content }),
});

/** Under the course's lock, so a colleague's change is over and seen here, or waits for this. */
async function addedBefore(
  tx: Transaction,
  actor: AuditActor,
  id: string,
  sent: NewCourse,
): Promise<CourseTryResult> {
  const { organisationId } = actor;
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted))
    .for('update');
  if (!course) {
    return 'deleted';
  }
  if (await isTakenOver(tx, actor, course, sent)) {
    return { course, isNew: false };
  }
  const result = await changeCourse(tx, organisationId, id, changesOfTry(sent), actor);
  if (result.status === 'no_such_tool') {
    return undefined;
  }
  if (result.status !== 'updated') {
    return { course, isNew: false };
  }
  await recordChange(tx, actor, course, result.course);
  return { course: result.course, isNew: false };
}

/** Makes the course of one try of a page: sent again with its key, no second course is made. */
export function createCourseOnce(
  db: Database,
  actor: AuditActor,
  sent: NewCourse,
  key: string,
): Promise<CourseTryResult> {
  const id = idOfTry('course', actor, key);
  return db.transaction(async (tx) => {
    await holdCategories(tx, actor.organisationId, sent);
    // The record outlives a course, so a key that was used never makes a second one.
    const { made } = await recordOfTry(tx, actor, 'course', id);
    const course = made ? 'there' : await insertCourse(tx, actor, sent, id);
    if (course === 'there') {
      return addedBefore(tx, actor, id, sent);
    }
    return course === 'no_such_tool' ? undefined : { course, isNew: true };
  });
}
