import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type CourseDeleted } from '../audit-course-files.js';
import { lockRules } from '../enrolment-rules/due.js';
import { holdLiveLtiTool } from '../lti/tools.js';
import { courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { setPublished } from './authoring.js';
import { type CourseRow, NO_CONTENT } from './content-values.js';
import { lastDeletion } from './last-deletion.js';
import { readModules } from './modules/read.js';
import { lessonsWithoutTool } from './modules/tools.js';
import { isDeleted } from './not-deleted.js';
import { timeText } from './raw.js';

/** What the course had when it was deleted, and does not have again. */
export interface NotRestored {
  enrolmentRules: number;
  learningPaths: number;
}

/** The titles of the first lessons whose tool was removed, and how many such lessons there are. */
export interface LessonsWithoutTool {
  titles: string[];
  count: number;
}
const NAMED_LESSONS = 3;

/**
 * `lost` is left out when the audit log no longer says. `toolRemoved`: the course was an LTI tool
 * that is not there any more, so it has no content. `lessonsWithoutTool`: the same happened to
 * lessons of it, which are still there. `deleted_again`: it came back since the deletion
 * that was seen, and what is there now is newer.
 */
export type CourseRestoreResult =
  | {
      status: 'restored';
      course: CourseRow;
      lost?: NotRestored;
      toolRemoved: boolean;
      lessonsWithoutTool?: LessonsWithoutTool;
    }
  | { status: 'not_found' | 'deleted_again' };

/** `deletion` tells this deletion from an earlier one: its time as text, as a Date loses digits. */
type DeletedCourse = CourseRow & { deletion: string };

/** A deleted course, held to the end: the clean-up passes over it. */
export async function holdDeleted(
  tx: Transaction,
  organisationId: string,
  id: string,
): Promise<DeletedCourse | undefined> {
  const [course] = await tx
    .select({ ...getTableColumns(courses), deletion: timeText(sql`${courses.deletedAt}`) })
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), isDeleted))
    .for('update');
  return course;
}

async function lostWith(tx: Transaction, course: CourseRow): Promise<NotRestored | undefined> {
  const event = await lastDeletion(tx, { ...course, courseId: course.id });
  const { ruleIds, pathIds } = (event?.details ?? {}) as Partial<CourseDeleted>;
  return ruleIds && pathIds
    ? { enrolmentRules: ruleIds.length, learningPaths: pathIds.length }
    : undefined;
}

// A tool can be removed while the course is deleted: it would open nothing any more.
async function withoutRemovedTool(tx: Transaction, course: CourseRow) {
  const { ltiToolId, organisationId, modulesRevision } = course;
  const isThere = ltiToolId === null || (await holdLiveLtiTool(tx, organisationId, ltiToolId));
  return isThere ? {} : { ...NO_CONTENT, modulesRevision: modulesRevision + 1 };
}

async function withoutTool(
  tx: Transaction,
  course: CourseRow,
): Promise<LessonsWithoutTool | undefined> {
  if (!course.hasModules) {
    return undefined;
  }
  const { modules } = await readModules(tx, course);
  const lessons = await lessonsWithoutTool(tx, course.organisationId, modules);
  const titles = lessons.slice(0, NAMED_LESSONS).map(({ title }) => title);
  return lessons.length === 0 ? undefined : { titles, count: lessons.length };
}

/**
 * Brings a deleted course back as a draft: the same id, with all that was in it. `seen` is the
 * deletion the caller saw in the list. Without it, it is the last one.
 */
export const restoreCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
  seen?: string,
): Promise<CourseRestoreResult> =>
  db.transaction(async (tx) => {
    const held = await holdDeleted(tx, actor.organisationId, id);
    if (!held) {
      return { status: 'not_found' };
    }
    if (seen !== undefined && seen !== held.deletion) {
      return { status: 'deleted_again' };
    }
    const content = await withoutRemovedTool(tx, held);
    const [course] = await tx
      .update(courses)
      .set({ ...content, deletedAt: null, deletedBy: null, updatedAt: sql`now()` })
      .where(eq(courses.id, id))
      .returning();
    await recordAudit(tx, actor, { action: 'course.restored', targetId: id, details: {} });
    const toolRemoved = held.ltiToolId !== null && course.ltiToolId === null;
    const lost = await lostWith(tx, course);
    const lessons = await withoutTool(tx, course);
    const told = { lost, toolRemoved, ...(lessons && { lessonsWithoutTool: lessons }) };
    return { status: 'restored', course, ...told };
  });

/**
 * For a course the LMS gives under a fixed id: a deleted one is back for people, as it was left.
 * At once, so that nobody who asks at the same moment is given the draft in between.
 */
export const bringBack = (db: Database, actor: AuditActor, id: string): Promise<void> =>
  db.transaction(async (tx) => {
    // Publishing asks for it, and it comes before the course.
    await lockRules(tx, actor.organisationId);
    if ((await restoreCourse(tx, actor, id)).status === 'restored') {
      await setPublished(tx, actor, id, true);
    }
  });
