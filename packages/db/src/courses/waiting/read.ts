import { and, asc, eq, inArray } from 'drizzle-orm';
import { courses, users, waitingCourseChanges } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { notDeleted } from '../not-deleted.js';
import {
  isKept,
  isWaiting,
  thisChange,
  type WaitingChangeKey,
  type WaitingChangeRow,
} from './rows.js';

export interface ShownWaitingChange extends WaitingChangeRow {
  /** Null when whoever asked is no longer there. */
  askedByName: string | null;
}

const ofCourse = (db: Database, organisationId: string, courseId: string) =>
  and(
    eq(waitingCourseChanges.courseId, courseId),
    eq(waitingCourseChanges.organisationId, organisationId),
    inArray(
      waitingCourseChanges.courseId,
      db.select({ id: courses.id }).from(courses).where(notDeleted),
    ),
  );

/** What waits in a course, the oldest first. */
export async function findWaitingChanges(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<ShownWaitingChange[]> {
  const rows = await db
    .select({ row: waitingCourseChanges, askedByName: users.displayName })
    .from(waitingCourseChanges)
    .leftJoin(users, eq(users.id, waitingCourseChanges.askedBy))
    .where(and(ofCourse(db, organisationId, courseId), isWaiting, isKept))
    .orderBy(asc(waitingCourseChanges.askedAt), asc(waitingCourseChanges.id));
  return rows.map(({ row, askedByName }) => ({ ...row, askedByName }));
}

/** One change, also when it is decided on, for as long as it is kept. */
export async function findWaitingChange(
  db: Database,
  key: WaitingChangeKey,
): Promise<WaitingChangeRow | undefined> {
  const [row] = await db
    .select()
    .from(waitingCourseChanges)
    .where(and(thisChange(key), ofCourse(db, key.organisationId, key.courseId), isKept));
  return row;
}
