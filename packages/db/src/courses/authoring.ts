import { and, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdCategories } from './category-lock.js';
import { recordChange, recordDetached } from './change-records.js';
import { changedMeanwhile, type ComparedField, type CourseSeen } from './changed-meanwhile.js';
import {
  contentColumns,
  isLaunchable,
  newContent,
  withLiveTool,
  type CourseContentValues,
  type CourseKindName,
  type CourseRow,
  type LinkShown,
} from './content-values.js';
import { dropPicture, inPlaceOfOthers } from './cover.js';
import { publishModules, type PublishResult } from './modules/publish.js';
import { isCourseStarted } from './started.js';

export { type CourseContentValues, type CourseKindName, type CourseRow, type LinkShown };

const { courses } = schema;

export interface NewCourse {
  title: string;
  description: string | null;
  objectives?: string[];
  category?: string | null;
  content: CourseContentValues | null;
  thumbnailUrl?: string | null;
  coverPhoto?: string | null;
}

const inOrganisation = (organisationId: string, id: string) =>
  and(eq(courses.id, id), eq(courses.organisationId, organisationId));

/** Undefined when the content names an LTI tool that is not registered or was removed. */
export function createCourse(
  db: Database,
  actor: AuditActor,
  values: NewCourse,
): Promise<CourseRow | undefined> {
  const { content, ...rest } = values;
  const { organisationId } = actor;
  return db.transaction(async (tx) => {
    await holdCategories(tx, organisationId, rest);
    const held = content && (await withLiveTool(tx, organisationId, content));
    if (content && !held) {
      return undefined;
    }
    const [course] = await tx
      .insert(courses)
      .values({ ...rest, organisationId, ...(held ? contentColumns(held) : {}) })
      .returning();
    await recordAudit(tx, actor, { action: 'course.created', targetId: course.id, details: {} });
    return course;
  });
}

export async function findCourse(
  db: Database,
  organisationId: string,
  id: string,
): Promise<CourseRow | undefined> {
  const [course] = await db.select().from(courses).where(inOrganisation(organisationId, id));
  return course;
}

export interface CourseChanges {
  title?: string;
  description?: string | null;
  /** Replaces them all. */
  objectives?: string[];
  category?: string | null;
  content?: CourseContentValues;
  /** Null takes the picture away. Setting this or the photo replaces any other picture. */
  thumbnailUrl?: string | null;
  coverPhoto?: string | null;
}

/**
 * `kind_in_use`: someone has started it. `not_launchable`: it is published and would be empty.
 * `no_file`: the content keeps an uploaded file the course does not have.
 * `has_modules`: its content is in its modules.
 */
export type CourseChangeResult =
  | { status: 'updated'; course: CourseRow }
  | { status: 'not_found' | 'no_such_tool' | ContentRefusal };

type ContentRefusal = 'kind_in_use' | 'not_launchable' | 'no_file' | 'has_modules';

const launchable = or(
  inArray(courses.kind, ['link', 'scorm', 'cmi5', 'coach', 'roleplay', 'lti']),
  and(eq(courses.kind, 'video'), isNotNull(courses.durationSeconds)),
);

export type CourseUpdateResult =
  | CourseChangeResult
  /** Someone else changed these since the author saw them, so nothing was saved. */
  | { status: 'changed_meanwhile'; fields: ComparedField[] };

/**
 * What an author changed. A save that leaves the course as it was is no change. `was` holds what
 * they saw before: a field that is something else by now is not replaced.
 */
export const updateCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
  changes: CourseChanges,
  was: CourseSeen = {},
): Promise<CourseUpdateResult> =>
  db.transaction(async (tx) => {
    await holdCategories(tx, actor.organisationId, changes);
    const mine = inOrganisation(actor.organisationId, id);
    const [before] = await tx.select().from(courses).where(mine).for('update');
    const fields = before ? changedMeanwhile(before, changes, was) : [];
    if (fields.length > 0) {
      return { status: 'changed_meanwhile', fields };
    }
    const result = await changeCourse(tx, actor.organisationId, id, changes, actor);
    if (result.status === 'updated') {
      await recordChange(tx, actor, before, result.course);
    }
    return result;
  });

type CurrentCourse = Pick<CourseRow, 'kind' | 'published' | 'hasModules' | 'videoId'>;

async function contentRefused(
  tx: Transaction,
  id: string,
  current: CurrentCourse,
  content: CourseContentValues,
): Promise<ContentRefusal | undefined> {
  if (current.hasModules) {
    return 'has_modules';
  }
  if (content.contentUrl === undefined && current.videoId === null) {
    return 'no_file';
  }
  if (current.published && !isLaunchable(content)) {
    return 'not_launchable';
  }
  const newKind = current.kind !== null && current.kind !== content.kind;
  return newKind && (await isCourseStarted(tx, id)) ? 'kind_in_use' : undefined;
}

const changed = (
  { content: _content, ...rest }: CourseChanges,
  held: CourseContentValues | undefined,
) => ({
  ...rest,
  ...inPlaceOfOthers(rest),
  ...(held ? newContent(held) : {}),
  updatedAt: sql`now()`,
});

/** The change on its own, for a transaction that has more to do. */
export async function changeCourse(
  tx: Transaction,
  organisationId: string,
  id: string,
  changes: CourseChanges,
  actor?: AuditActor,
): Promise<CourseChangeResult> {
  const { content } = changes;
  // Held to the end, and a launch asks for a share of the same row: the kind cannot change
  // between this look at the attempts and the write.
  const { kind, published, hasModules, videoId } = courses;
  const [current] = await tx
    .select({ kind, published, hasModules, videoId })
    .from(courses)
    .where(inOrganisation(organisationId, id))
    .for('update');
  if (!current) {
    return { status: 'not_found' };
  }
  const held = content && (await withLiveTool(tx, organisationId, content));
  if (content && !held) {
    return { status: 'no_such_tool' };
  }
  const refused = held && (await contentRefused(tx, id, current, held));
  if (refused) {
    return { status: refused };
  }
  const [course] = await tx
    .update(courses)
    .set(changed(changes, held))
    .where(inOrganisation(organisationId, id))
    .returning();
  await dropPicture(tx, course);
  if (actor && course.videoId === null) {
    await recordDetached(tx, actor, id, current.videoId);
  }
  return { status: 'updated', course };
}

const PUBLISHED = 'course.published';
const UNPUBLISHED = 'course.unpublished';

/** Undefined when it was so already, or may not be. */
const turn = (
  db: Database,
  actor: AuditActor,
  id: string,
  published: boolean,
): Promise<CourseRow | undefined> =>
  db.transaction(async (tx) => {
    const mine = inOrganisation(actor.organisationId, id);
    const [course] = await tx
      .update(courses)
      .set({ published, updatedAt: sql`now()` })
      .where(and(mine, ne(courses.published, published), published ? launchable : undefined))
      .returning();
    if (course) {
      const action = published ? PUBLISHED : UNPUBLISHED;
      await recordAudit(tx, actor, { action, targetId: id, details: {} });
    }
    return course;
  });

export async function setPublished(
  db: Database,
  actor: AuditActor,
  id: string,
  published: boolean,
): Promise<PublishResult> {
  const course = await turn(db, actor, id, published);
  if (course) {
    return { status: 'updated', course };
  }
  const found = await findCourse(db, actor.organisationId, id);
  if (published && found?.hasModules) {
    return publishModules(db, actor, id);
  }
  if (found?.published === published) {
    return { status: 'updated', course: found };
  }
  return { status: found ? 'not_launchable' : 'not_found' };
}
