import { and, asc, eq, notExists, sql } from 'drizzle-orm';
import { hasText } from '../search-text.js';
import { recordAudit, type Transaction } from '../audit.js';
import { faultOf, FOREIGN_KEY_VIOLATION } from '../db-fault.js';
import { idOfTry, wasMade } from '../made-by-try.js';
import { coverColumns } from '../courses/cover.js';
import { notDeleted } from '../courses/not-deleted.js';
import { toPage, type Page } from '../courses/paging.js';
import * as schema from '../schema.js';
import { requireSeen } from '../seen-name.js';
import { type Database } from '../sign-in.js';
import {
  type PathActor,
  type PathChanges,
  type PathKey,
  type PathRecord,
  type PathWithCourses,
} from './types.js';

const { courses, learningPathAssignments, learningPathCourses, learningPaths } = schema;

const sortTitle = sql<string>`lower(${learningPaths.title})`;
const courseCount = sql<number>`(select count(*)::int from ${learningPathCourses}
  where ${learningPathCourses.pathId} = ${learningPaths.id})`;

const PATH_COLUMNS = {
  id: learningPaths.id,
  title: learningPaths.title,
  description: learningPaths.description,
  createdAt: learningPaths.createdAt,
  updatedAt: learningPaths.updatedAt,
};

export const pathIn = (organisationId: string, id: string) =>
  and(eq(learningPaths.id, id), eq(learningPaths.organisationId, organisationId));

/** The courses of a path in order, with what a builder needs to see of each. */
export function coursesOf(db: Database, pathId: string) {
  return db
    .select({
      id: courses.id,
      title: courses.title,
      published: courses.published,
      ...coverColumns,
    })
    .from(learningPathCourses)
    .innerJoin(courses, eq(courses.id, learningPathCourses.courseId))
    .where(and(eq(learningPathCourses.pathId, pathId), notDeleted))
    .orderBy(asc(learningPathCourses.position), asc(courses.id));
}

export async function findPath(
  db: Database,
  organisationId: string,
  id: string,
): Promise<PathWithCourses | undefined> {
  const [path] = await db
    .select(PATH_COLUMNS)
    .from(learningPaths)
    .where(pathIn(organisationId, id));
  if (!path) {
    return undefined;
  }
  // Counted from what is shown: a second read could see another moment.
  const shown = await coursesOf(db, id);
  return { ...path, courseCount: shown.length, courses: shown };
}

export interface PathFilter {
  organisationId: string;
  search?: string;
  after?: PathKey;
  limit: number;
}

/** Ordered by title without regard to case. */
export async function listPaths(
  db: Database,
  { organisationId, search, after, limit }: PathFilter,
): Promise<Page<PathRecord, PathKey>> {
  const rows = await db
    .select({ ...PATH_COLUMNS, courseCount, sortTitle })
    .from(learningPaths)
    .where(
      and(
        eq(learningPaths.organisationId, organisationId),
        search ? hasText(learningPaths.title, search) : undefined,
        after
          ? sql`(${sortTitle}, ${learningPaths.id}) > (${after.title}, ${after.id})`
          : undefined,
      ),
    )
    .orderBy(asc(sortTitle), asc(learningPaths.id))
    .limit(limit + 1);
  const page = toPage(rows, limit, (row) => ({ title: row.sortTitle, id: row.id }));
  return { ...page, items: page.items.map(({ sortTitle: _key, ...path }) => path) };
}

export interface NewPath {
  title: string;
  description?: string | null;
}

/**
 * With a `key`, sending it again makes nothing and answers the path as it is by now. `deleted`: the
 * path of this key was made, and deleted since.
 */
export function createPath(
  db: Database,
  actor: PathActor,
  { key, ...given }: NewPath & { key?: string },
): Promise<PathWithCourses | 'deleted'> {
  const id = key === undefined ? undefined : idOfTry('learning-path', actor, key);
  return db.transaction(async (tx) => {
    const before = id !== undefined && (await wasMade(tx, actor, 'learning_path', id));
    const [made] = before
      ? []
      : await tx
          .insert(learningPaths)
          .values({ id, organisationId: actor.organisationId, ...given })
          .onConflictDoNothing()
          .returning({ id: learningPaths.id });
    if (!made) {
      return (await findPath(tx, actor.organisationId, id as string)) ?? 'deleted';
    }
    await recordAudit(tx, actor, {
      action: 'learning_path.created',
      targetId: made.id,
      details: {},
    });
    return (await findPath(tx, actor.organisationId, made.id)) as PathWithCourses;
  });
}

const changedFields = (changes: PathChanges, before: PathChanges) =>
  (['title', 'description'] as const).filter(
    (field) => changes[field] !== undefined && changes[field] !== before[field],
  );

export function updatePath(db: Database, actor: PathActor, id: string, changes: PathChanges) {
  return db.transaction(async (tx) => {
    const mine = pathIn(actor.organisationId, id);
    const [before] = await tx
      .select({ title: learningPaths.title, description: learningPaths.description })
      .from(learningPaths)
      .where(mine)
      .for('no key update');
    if (!before) {
      return undefined;
    }
    requireSeen('title', changes.title, before.title);
    const changed = changedFields(changes, before);
    if (changed.length > 0) {
      await tx
        .update(learningPaths)
        .set({ ...changes, updatedAt: sql`now()` })
        .where(mine);
      const details = { changed };
      await recordAudit(tx, actor, { action: 'learning_path.updated', targetId: id, details });
    }
    return findPath(tx, actor.organisationId, id);
  });
}

const assignmentsOf = (tx: Transaction) =>
  tx
    .select({ id: learningPathAssignments.id })
    .from(learningPathAssignments)
    .where(eq(learningPathAssignments.pathId, learningPaths.id));

export type DeletePathResult = 'deleted' | 'not_found' | 'in_use';

async function deleteOnce(
  tx: Transaction,
  actor: PathActor,
  id: string,
): Promise<DeletePathResult> {
  const [gone] = await tx
    .delete(learningPaths)
    .where(and(pathIn(actor.organisationId, id), notExists(assignmentsOf(tx))))
    .returning({ name: learningPaths.title });
  if (!gone) {
    const [kept] = await tx
      .select({ id: learningPaths.id })
      .from(learningPaths)
      .where(pathIn(actor.organisationId, id));
    return kept ? 'in_use' : 'not_found';
  }
  await recordAudit(tx, actor, { action: 'learning_path.deleted', targetId: id, details: gone });
  return 'deleted';
}

/** A path still given to anyone is left alone: its assignments have to go first. */
export async function deletePath(
  db: Database,
  actor: PathActor,
  id: string,
): Promise<DeletePathResult> {
  try {
    return await db.transaction((tx) => deleteOnce(tx, actor, id));
  } catch (err) {
    // It was given to someone between the look and the delete.
    if (faultOf(err).code === FOREIGN_KEY_VIOLATION) {
      return 'in_use';
    }
    throw err;
  }
}
