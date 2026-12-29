import { type Database, sweepPages } from '@open-lms/db';
import { sweepDeletedCourses } from '../deleted-courses.js';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

export async function sweepLessonPages(db: Database, log: Log) {
  try {
    const { pages, pictures } = await sweepPages(db);
    if (pages + pictures > 0) {
      log({ level: 'info', msg: 'unused lesson pages removed', pages, pictures });
    }
    return { succeeded: pages + pictures, failed: 0 };
  } catch (err) {
    log({ level: 'error', msg: 'lesson page sweep failed', error: reasonOf(err) });
    return { succeeded: 0, failed: 1 };
  }
}

/**
 * Sweeps now and then once a day, the deleted courses first: no lesson names their pages after
 * that. Safe on several API servers at once.
 */
export function startPageSweep(db: Database, log: Log): () => void {
  const work = async () => {
    const courses = await sweepDeletedCourses(db, log);
    const pages = await sweepLessonPages(db, log);
    return {
      succeeded: courses.succeeded + pages.succeeded,
      failed: courses.failed + pages.failed,
    };
  };
  return jobSchedule({ db, name: 'lesson-pages', log, everyMs: EVERY_MS, work });
}
