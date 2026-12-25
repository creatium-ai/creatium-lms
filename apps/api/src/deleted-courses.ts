import { type Database, deleteOldCourses, deleteOldItems } from '@open-lms/db';
import { reasonOf } from './errors.js';
import { type Log } from './http/request-context.js';

interface CleanUp<T> {
  /** What it removes: "deleted course". */
  what: string;
  /** Removes them one by one, and answers how many went. */
  run: (db: Database, onFailed: (one: T, error: unknown) => void) => Promise<number>;
}

/** Never throws, and logs no more than ids. */
const sweepOld =
  <T extends object>({ what, run }: CleanUp<T>) =>
  async (db: Database, log: Log): Promise<void> => {
    try {
      const removed = await run(db, (one, error) =>
        log({
          level: 'error',
          msg: `${what} not removed, it will be tried again`,
          ...one,
          error: reasonOf(error),
        }),
      );
      if (removed > 0) {
        log({ level: 'info', msg: `${what}s removed for good`, removed });
      }
    } catch (error) {
      log({ level: 'error', msg: `${what} sweep failed`, error: reasonOf(error) });
    }
  };

/** Deletes the courses for good that were deleted a month ago. */
export const sweepDeletedCourses = sweepOld({ what: 'deleted course', run: deleteOldCourses });

/** Deletes the lessons that were taken out of their course a month ago and nobody had started. */
export const sweepRemovedLessons = sweepOld({ what: 'removed lesson', run: deleteOldItems });
