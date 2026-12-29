import { type Database, sweepPages } from '@open-lms/db';
import { sweepDeletedCourses } from '../deleted-courses.js';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { sweepWaitingChanges } from '../waiting-changes/sweep.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

export async function sweepLessonPages(db: Database, log: Log): Promise<void> {
  try {
    const { pages, pictures } = await sweepPages(db);
    if (pages + pictures > 0) {
      log({ level: 'info', msg: 'unused lesson pages removed', pages, pictures });
    }
  } catch (err) {
    log({ level: 'error', msg: 'lesson page sweep failed', error: reasonOf(err) });
  }
}

/**
 * Sweeps now and then once a day, the deleted courses first: no lesson names their pages after
 * that. Safe on several API servers at once.
 */
export function startPageSweep(db: Database, log: Log): () => void {
  const sweep = async () => {
    await sweepDeletedCourses(db, log);
    await sweepLessonPages(db, log);
    await sweepWaitingChanges(db, log);
  };
  void sweep();
  const timer = setInterval(() => void sweep(), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
