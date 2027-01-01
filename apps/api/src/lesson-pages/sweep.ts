import { type Database, sweepPages } from '@open-lms/db';
import { sweepDeletedCourses, sweepRemovedLessons } from '../deleted-courses.js';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

export async function sweepLessonPages(db: Database, log: Log) {
  let pages = 0;
  let pictures = 0;
  let failed = 0;
  try {
    const result = await sweepPages(db, (removed) => {
      pages = removed;
    });
    pages = result.pages;
    pictures = result.pictures;
  } catch (err) {
    log({ level: 'error', msg: 'lesson page sweep failed', error: reasonOf(err) });
    failed = 1;
  }
  if (pages + pictures > 0) {
    log({ level: 'info', msg: 'unused lesson pages removed', pages, pictures });
  }
  return { succeeded: pages + pictures, failed };
}

/**
 * Sweeps now and then once a day, the deleted courses first: no lesson names their pages after
 * that. Safe on several API servers at once.
 */
export function startPageSweep(db: Database, log: Log) {
  const work = async () => {
    const lessons = await sweepRemovedLessons(db, log);
    const courses = await sweepDeletedCourses(db, log);
    const pages = await sweepLessonPages(db, log);
    return {
      succeeded: lessons.succeeded + courses.succeeded + pages.succeeded,
      failed: lessons.failed + courses.failed + pages.failed,
    };
  };
  return jobSchedule({ db, name: 'lesson-pages', log, everyMs: EVERY_MS, work });
}
