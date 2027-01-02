import { type Database, sweepCoursePreviews } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';
import { jobSchedule } from '../../jobs/track.js';

const EVERY_MS = 15 * 60 * 1000;

/** A closed tab need not get a chance to tell the server about Cancel. */
export function startPreviewSweep(db: Database, log: Log): () => void {
  const work = async () => {
    try {
      await sweepCoursePreviews(db);
    } catch (error) {
      log({ level: 'error', msg: 'course preview sweep failed', error: reasonOf(error) });
      return { succeeded: 0, failed: 1 };
    }
  };
  return jobSchedule({ db, name: 'course-previews', log, work, everyMs: EVERY_MS });
}
