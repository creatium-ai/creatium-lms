import { type Database, sweepPages } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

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

/** Sweeps now and then once a day. Safe on several API servers at once. */
export function startPageSweep(db: Database, log: Log): () => void {
  void sweepLessonPages(db, log);
  const timer = setInterval(() => void sweepLessonPages(db, log), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
