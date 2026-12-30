import { sendDueNotifications, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { fcmClient, type Authorize } from './fcm.js';
import { pushAlerts } from './push.js';
import type { PushSettings } from './settings.js';

async function sweep(db: Database, log: Log, authorize?: Authorize) {
  let failed = 0;
  const onFailure = (error: unknown) => {
    failed += 1;
    log({ level: 'error', msg: 'notification sweep failed', error: reasonOf(error) });
  };
  const succeeded = await sendDueNotifications(db, onFailure).catch((error: unknown) => {
    onFailure(error);
    return 0;
  });
  const alerts = authorize ? await pushAlerts(db, log, authorize) : { succeeded: 0, failed: 0 };
  return { succeeded: succeeded + alerts.succeeded, failed: failed + alerts.failed };
}

export function startNotificationSweep(db: Database, log: Log, settings?: PushSettings) {
  const authorize = settings && fcmClient(settings);
  return jobSchedule({
    db,
    log,
    name: 'notifications',
    everyMs: 30_000,
    work: () => sweep(db, log, authorize),
  });
}
