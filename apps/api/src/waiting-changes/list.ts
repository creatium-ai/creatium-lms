import { type ShownChange, type WaitingChange } from '@open-lms/contracts';
import { findWaitingChanges, type ShownWaitingChange } from '@open-lms/db';
import { type CourseNow, readCourseNow } from '../draft-courses/course-now.js';
import { ApiError } from '../errors.js';
import { changeOf } from './change-of.js';
import { nameOf } from './name.js';
import { type Reader } from './show/by.js';
import { showChange } from './show/index.js';

/** Null when the change no longer fits the course. */
async function shownOr(show: Promise<ShownChange>): Promise<ShownChange | null> {
  try {
    return await show;
  } catch (fault) {
    if (fault instanceof ApiError) {
      return null;
    }
    throw fault;
  }
}

async function toWaiting(
  by: Reader,
  now: CourseNow,
  row: ShownWaitingChange,
): Promise<WaitingChange> {
  const change = changeOf(row);
  return {
    id: row.id,
    kind: change.kind,
    name: nameOf(now, change),
    askedBy: row.askedByName,
    assistant: row.via,
    askedAt: row.askedAt.toISOString(),
    shown: await shownOr(showChange(by, now, change)),
  };
}

/** What waits in a course, each with what it would change in the course as it is now. */
export async function listWaiting(by: Reader, courseId: string): Promise<WaitingChange[]> {
  const now = await readCourseNow(by, courseId);
  const rows = await findWaitingChanges(by.db, by.principal.organisationId, courseId);
  return Promise.all(rows.map((row) => toWaiting(by, now, row)));
}
