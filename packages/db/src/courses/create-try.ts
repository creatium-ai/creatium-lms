import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../audit.js';
import { idOfTry, wasMade } from '../made-by-try.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdCategories, requireRoom } from './category-limit.js';
import { type CourseRow } from './content-values.js';
import { insertCourse, type NewCourse } from './insert.js';
import { notDeleted } from './not-deleted.js';

/**
 * `isNew` is false for a try sent again. `deleted`: the course of this key was made, and deleted
 * since. Undefined: the content names a tool that is not there.
 */
export type CourseTryResult = { course: CourseRow; isNew: boolean } | 'deleted' | undefined;

/**
 * A try sent again writes nothing: what was made of the course since holds. The share of its row
 * makes a change that is under way, a publish too, be over before the course is answered.
 */
async function addedBefore(
  tx: Transaction,
  { organisationId }: AuditActor,
  id: string,
): Promise<CourseTryResult> {
  const [course] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted))
    .for('share');
  return course ? { course, isNew: false } : 'deleted';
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
    const [category] = await holdCategories(tx, actor.organisationId, [sent.category]);
    // The record outlives a course, so a key that was used never makes a second one.
    const made = await wasMade(tx, actor, 'course', id);
    // Only a course that is new is counted: a try sent again writes nothing.
    if (!made) {
      await requireRoom(tx, actor.organisationId, [category]);
    }
    const course = made ? 'there' : await insertCourse(tx, actor, { ...sent, category }, id);
    if (course === 'there') {
      return addedBefore(tx, actor, id);
    }
    return course === 'no_such_tool' ? undefined : { course, isNew: true };
  });
}
