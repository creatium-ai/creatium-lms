import { type Database, sweepCoursePreviews } from '@open-lms/db';
import { reasonOf } from '../../errors.js';
import { type Log } from '../../http/request-context.js';

const EVERY_MS = 15 * 60 * 1000;

/** A closed tab need not get a chance to tell the server about Cancel. */
export function startPreviewSweep(db: Database, log: Log): void {
  const sweep = () => {
    void sweepCoursePreviews(db).catch((error: unknown) =>
      log({ level: 'error', msg: 'course preview sweep failed', error: reasonOf(error) }),
    );
  };
  sweep();
  setInterval(sweep, EVERY_MS).unref();
}
