import { type Database, deleteOldCourses, deleteOldItems } from '@open-lms/db';
import { reasonOf } from './errors.js';
import { type Log } from './http/request-context.js';

/** Deletes the courses for good that were deleted a month ago. Never throws. */
export async function sweepDeletedCourses(db: Database, log: Log) {
  let failures = 0;
  try {
    const courses = await deleteOldCourses(db, (course, error) => {
      failures += 1;
      log({
        level: 'error',
        msg: 'deleted course not removed, it will be tried again',
        ...course,
        error: reasonOf(error),
      });
    });
    if (courses > 0) {
      log({ level: 'info', msg: 'deleted courses removed for good', courses });
    }
    return { succeeded: courses, failed: failures };
  } catch (error) {
    log({ level: 'error', msg: 'deleted course sweep failed', error: reasonOf(error) });
    return { succeeded: 0, failed: failures + 1 };
  }
}

/** Deletes unstarted lessons whose restore window has ended. */
export async function sweepRemovedLessons(db: Database, log: Log) {
  let failures = 0;
  try {
    const removed = await deleteOldItems(db, (lesson, error) => {
      failures += 1;
      log({
        level: 'error',
        msg: 'removed lesson not removed, it will be tried again',
        ...lesson,
        error: reasonOf(error),
      });
    });
    if (removed > 0) {
      log({ level: 'info', msg: 'removed lessons removed for good', removed });
    }
    return { succeeded: removed, failed: failures };
  } catch (error) {
    log({ level: 'error', msg: 'removed lesson sweep failed', error: reasonOf(error) });
    return { succeeded: 0, failed: failures + 1 };
  }
}
