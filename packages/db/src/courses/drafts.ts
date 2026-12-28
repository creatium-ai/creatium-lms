import { and, eq } from 'drizzle-orm';
import { type AuditActor } from '../audit.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { changeCourse, type CourseChangeResult, type CourseChanges } from './authoring.js';
import { holdCategories } from './category-lock.js';
import { recordChange } from './change-records.js';
import { detailsRevision } from './details-revision.js';
import { holdForItems } from './modules/publish.js';
import { type SavedModules, type SaveModulesResult, saveInto } from './modules/save.js';
import { notDeleted } from './not-deleted.js';

/** The course is published: people are learning from it, so it stays as it is. */
interface IsPublished {
  status: 'published';
}

/** `changed`: someone changed the details after they were read. */
export type UpdateDraftResult = CourseChangeResult | IsPublished | { status: 'changed' };

export interface ReadDraft {
  id: string;
  /** The one of the details the change was made from. */
  detailsRevision: string;
}

type DetailChanges = Pick<CourseChanges, 'title' | 'description' | 'objectives' | 'category'>;

/**
 * Changes the details of a course that isn't published. Publishing asks for the same row, so it
 * can't come between this look and the write.
 */
export const updateDraft = (
  db: Database,
  actor: AuditActor,
  { id, detailsRevision: read }: ReadDraft,
  changes: DetailChanges,
): Promise<UpdateDraftResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    await holdCategories(tx, organisationId, changes);
    const mine = and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted);
    const [before] = await tx.select().from(courses).where(mine).for('update');
    if (!before) {
      return { status: 'not_found' };
    }
    if (before.published) {
      return { status: 'published' };
    }
    if (detailsRevision(before) !== read) {
      return { status: 'changed' };
    }
    const result = await changeCourse(tx, organisationId, id, changes, actor);
    if (result.status === 'updated') {
      await recordChange(tx, actor, before, result.course);
    }
    return result;
  });

/** Saves the modules as `saveCourseModules` does, but only of a course that isn't published. */
export const saveDraftModules = (
  db: Database,
  actor: AuditActor,
  saved: SavedModules,
): Promise<SaveModulesResult | IsPublished> =>
  db.transaction(async (tx) => {
    const course = await holdForItems(tx, actor.organisationId, saved.courseId);
    if (!course) {
      return { status: 'not_found' };
    }
    return course.published ? { status: 'published' } : saveInto(tx, actor, course, saved);
  });
