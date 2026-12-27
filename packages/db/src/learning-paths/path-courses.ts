import { and, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { faultOf, FOREIGN_KEY_VIOLATION } from '../db-fault.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { findPath, pathIn } from './paths.js';
import { type PathActor, type PathWithCourses } from './types.js';

const { courses, learningPathAssignments, learningPathCourses, learningPaths } = schema;

export interface PathCoursesChange {
  pathId: string;
  /** Every course of the path, in order. */
  courseIds: string[];
  /** The list the caller read, when the change counts only for that one. */
  was?: string[];
  /** Whether the caller may enrol people: changing the courses of a given path does. */
  mayEnrol: boolean;
}

/**
 * `assigned`: the path is given to people, and the caller may not change their enrolments.
 * `changed`: the list is no longer the one that was read. `unchanged`: it is already as asked for,
 * as after an answer that was lost, so nothing was written.
 */
export type PathCoursesResult =
  | { status: 'set'; path: PathWithCourses; unchanged?: true }
  | { status: 'not_found' | 'course_not_found' | 'assigned' | 'changed' };

const sameList = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length &&
  one.every((id, at) => id.toLowerCase() === other[at].toLowerCase());

/** What a change from an older list comes to. Undefined when the list is still the one read. */
async function sinceRead(
  tx: Transaction,
  organisationId: string,
  { pathId, courseIds, was }: PathCoursesChange,
): Promise<PathCoursesResult | undefined> {
  if (!was) {
    return undefined;
  }
  const path = (await findPath(tx, organisationId, pathId)) as PathWithCourses;
  const now = path.courses.map(({ id }) => id);
  if (sameList(now, courseIds)) {
    return { status: 'set', path, unchanged: true };
  }
  return sameList(now, was) ? undefined : { status: 'changed' };
}

async function isAssigned(tx: Transaction, pathId: string): Promise<boolean> {
  const [found] = await tx
    .select({ id: learningPathAssignments.id })
    .from(learningPathAssignments)
    .where(eq(learningPathAssignments.pathId, pathId))
    .limit(1);
  return found !== undefined;
}

async function allInOrganisation(tx: Transaction, organisationId: string, ids: string[]) {
  if (ids.length === 0) {
    return true;
  }
  const [{ found }] = await tx
    .select({ found: sql<number>`count(*)::int` })
    .from(courses)
    .where(and(inArray(courses.id, ids), eq(courses.organisationId, organisationId), notDeleted));
  return found === ids.length;
}

// Only what differs is written: a course that stays keeps its row, so nobody's enrolment moves.
async function writeCourses(tx: Transaction, organisationId: string, change: PathCoursesChange) {
  const { pathId, courseIds } = change;
  await tx
    .delete(learningPathCourses)
    .where(
      and(
        eq(learningPathCourses.pathId, pathId),
        courseIds.length > 0 ? notInArray(learningPathCourses.courseId, courseIds) : undefined,
      ),
    );
  if (courseIds.length > 0) {
    const rows = courseIds.map((courseId, position) => ({
      organisationId,
      pathId,
      courseId,
      position,
    }));
    await tx
      .insert(learningPathCourses)
      .values(rows)
      .onConflictDoUpdate({
        target: [learningPathCourses.pathId, learningPathCourses.courseId],
        set: { position: sql`excluded.position` },
      });
  }
}

async function setOnce(
  tx: Transaction,
  actor: PathActor,
  change: PathCoursesChange,
): Promise<PathCoursesResult> {
  const { organisationId } = actor;
  // The lock first, as every apply takes it before the rows it changes.
  await tx.execute(sql`select enrolment_rules_lock(${organisationId})`);
  const [path] = await tx
    .select({ id: learningPaths.id })
    .from(learningPaths)
    .where(pathIn(organisationId, change.pathId))
    .for('no key update');
  if (!path) {
    return { status: 'not_found' };
  }
  if (!change.mayEnrol && (await isAssigned(tx, path.id))) {
    return { status: 'assigned' };
  }
  // Under the locks: no other writer of the list can come between this look and the write.
  const settled = await sinceRead(tx, organisationId, change);
  if (settled) {
    return settled;
  }
  if (!(await allInOrganisation(tx, organisationId, change.courseIds))) {
    return { status: 'course_not_found' };
  }
  await writeCourses(tx, organisationId, change);
  await tx
    .update(learningPaths)
    .set({ updatedAt: sql`now()` })
    .where(eq(learningPaths.id, path.id));
  await recordAudit(tx, actor, {
    action: 'learning_path.courses_set',
    targetId: path.id,
    details: {},
  });
  const saved = await findPath(tx, organisationId, path.id);
  return { status: 'set', path: saved as PathWithCourses };
}

/**
 * Sets the courses of a path and their order. In the same transaction everyone on the path is
 * enrolled in a course that came in, and loses one that left unless something else holds it.
 */
export async function setPathCourses(
  db: Database,
  actor: PathActor,
  change: PathCoursesChange,
): Promise<PathCoursesResult> {
  try {
    return await db.transaction((tx) => setOnce(tx, actor, change));
  } catch (err) {
    // A course deleted between the look and the write.
    if (faultOf(err).code === FOREIGN_KEY_VIOLATION) {
      return { status: 'course_not_found' };
    }
    throw err;
  }
}
