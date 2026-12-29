import { removeOldEmails, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

export async function sweepMailQueue(db: Database, log: Log) {
  try {
    const emails = await removeOldEmails(db);
    if (emails > 0) {
      log({ level: 'info', msg: 'old emails removed from the queue', emails });
    }
    return { succeeded: emails, failed: 0 };
  } catch (err) {
    log({ level: 'error', msg: 'mail queue sweep failed', error: reasonOf(err) });
    return { succeeded: 0, failed: 1 };
  }
}

/** Sweeps now and then once a day. Safe on several API servers at once. */
export function startMailSweep(db: Database, log: Log): () => void {
  return jobSchedule({
    db,
    name: 'old-mail',
    log,
    work: () => sweepMailQueue(db, log),
    everyMs: EVERY_MS,
  });
}
