import { type Database, deleteOldCourses } from '@open-lms/db';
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
