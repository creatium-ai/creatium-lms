import { removeOldEmails, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';

const EVERY_MS = 24 * 60 * 60 * 1000;

export async function sweepMailQueue(db: Database, log: Log): Promise<void> {
  try {
    const emails = await removeOldEmails(db);
    if (emails > 0) {
      log({ level: 'info', msg: 'old emails removed from the queue', emails });
    }
  } catch (err) {
    log({ level: 'error', msg: 'mail queue sweep failed', error: reasonOf(err) });
  }
}

/** Sweeps now and then once a day. Safe on several API servers at once. */
export function startMailSweep(db: Database, log: Log): () => void {
  void sweepMailQueue(db, log);
  const timer = setInterval(() => void sweepMailQueue(db, log), EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
