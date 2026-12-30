import { sendDueNotifications, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';

async function sweep(db: Database, log: Log) {
  let failed = 0;
  const onFailure = (error: unknown) => {
    failed += 1;
    log({ level: 'error', msg: 'notification sweep failed', error: reasonOf(error) });
  };
  const succeeded = await sendDueNotifications(db, onFailure).catch((error: unknown) => {
    onFailure(error);
    return 0;
  });
  return { succeeded, failed };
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
