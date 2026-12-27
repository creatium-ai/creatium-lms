import { and, eq, ne, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { holdCategories } from './category-lock.js';
import { recordChange, recordDetached } from './change-records.js';
import { contentRefused, type ContentRefusal } from './content-refused.js';
import {
  changedMeanwhile,
  type ChangedMeanwhile,
  type CourseChanges,
  type CourseSeen,
} from './changed-meanwhile.js';
import {
  contentColumns,
  launchable,
  newContent,
  withLiveTool,
  type CourseContentValues,
  type CourseKindName,
  type CourseRow,
  type LinkShown,
} from './content-values.js';
import { dropPicture, inPlaceOfOthers } from './cover.js';
import { isUnseen, publishModules, type PublishResult } from './modules/publish.js';
import { notDeleted } from './not-deleted.js';
import { endUploadsFor } from './opens-another.js';
import { refusedAsLive, WentLive, type PublishedMeanwhile } from './published-meanwhile.js';

export { type CourseContentValues, type CourseKindName, type CourseRow, type LinkShown };
export { type CourseChanges };

const { courses } = schema;

export interface NewCourse {
  title: string;
  description: string | null;
  objectives?: string[];
  category?: string | null;
  content: CourseContentValues | null;
  thumbnailUrl?: string | null;
  coverPhoto?: string | null;
  inOrder?: boolean;
}

const inOrganisation = (organisationId: string, id: string) =>
  and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted);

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

/**
 * `kind_in_use`: someone has started it. `not_launchable`: it is published and would be empty.
 * `no_file`: the content keeps an uploaded file the course does not have.
 * `has_modules`: its content is in its modules.
 */
export type CourseChangeResult =
  | { status: 'updated'; course: CourseRow }
  | { status: 'not_found' | 'no_such_tool' | ContentRefusal };

export type CourseUpdateResult = CourseChangeResult | ChangedMeanwhile | PublishedMeanwhile;

/**
 * What an author changed. A save that leaves the course as it was is no change. `was` holds what
 * they saw before: a field that is something else by now is not replaced, and a draft that is
 * published by now is not changed.
 */
export const updateCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
  changes: CourseChanges,
  was: CourseSeen & { wasPublished?: boolean } = {},
): Promise<CourseUpdateResult> => {
  const saved = db.transaction<CourseUpdateResult>(async (tx) => {
    await holdCategories(tx, actor.organisationId, changes);
    const mine = inOrganisation(actor.organisationId, id);
    const [before] = await tx.select().from(courses).where(mine).for('update');
    // `changeCourse` looks again, and would find a course that was restored since.
    if (!before) {
      return { status: 'not_found' };
    }
    const refused = changedMeanwhile(before, changes, was);
    if (refused) {
      return refused;
    }
    const result = await changeCourse(tx, actor.organisationId, id, changes, actor);
    if (result.status === 'updated') {
      const isChanged = await recordChange(tx, actor, before, result.course);
      if (isChanged && before.published && was.wasPublished === false) {
        throw new WentLive();
      }
    }
    return result;
  });
  return saved.catch(refusedAsLive);
};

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
  const [current] = await tx
    .select()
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
  await endUploadsFor(tx, current, course, held);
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
  seen: number | undefined,
): Promise<CourseRow | undefined> =>
  db.transaction(async (tx) => {
    const mine = inOrganisation(actor.organisationId, id);
    const asSeen = seen === undefined ? undefined : eq(courses.modulesRevision, seen);
    const mayBe = published ? and(launchable, asSeen) : undefined;
    const [course] = await tx
      .update(courses)
      .set({ published, updatedAt: sql`now()` })
      .where(and(mine, ne(courses.published, published), mayBe))
      .returning();
    if (course) {
      const action = published ? PUBLISHED : UNPUBLISHED;
      await recordAudit(tx, actor, { action, targetId: id, details: {} });
    }
    return course;
  });

/** What a course of one part answers without a change: it is another than was seen, or so already. */
function asItIs(found: CourseRow, published: boolean, seen?: number): PublishResult | undefined {
  if (published && isUnseen(found, seen)) {
    return { status: 'modules_changed' };
  }
  return found.published === published ? { status: 'updated', course: found } : undefined;
}

/** `seen` is the revision of the modules that whoever publishes looked at. Left out: not known. */
export async function setPublished(
  db: Database,
  actor: AuditActor,
  id: string,
  published: boolean,
  seen?: number,
): Promise<PublishResult> {
  const course = await turn(db, actor, id, published, seen);
  if (course) {
    return { status: 'updated', course };
  }
  const found = await findCourse(db, actor.organisationId, id);
  if (!found) {
    return { status: 'not_found' };
  }
  if (published && found.hasModules) {
    return publishModules(db, actor, id, seen);
  }
  const known = asItIs(found, published, seen);
  if (known) {
    return known;
  }
  // It can be back, or changed, since the first look: what is in its way is asked of it as it is.
  const late = await turn(db, actor, id, published, seen);
  return late ? { status: 'updated', course: late } : { status: 'not_launchable' };
}
