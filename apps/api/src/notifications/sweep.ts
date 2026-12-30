import { sendDueNotifications, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

async function sweep(db: Database, log: Log) {
  try {
    return { succeeded: await sendDueNotifications(db), failed: 0 };
  } catch (error) {
    log({ level: 'error', msg: 'notification sweep failed', error: reasonOf(error) });
    return { succeeded: 0, failed: 1 };
  }
}

export function startNotificationSweep(db: Database, log: Log) {
  return jobSchedule({
    db,
    log,
    name: 'notifications',
    everyMs: 30_000,
    work: () => sweep(db, log),
  });
}
