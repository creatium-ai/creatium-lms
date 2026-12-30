import { sendDueNotifications, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { fcmClient, type Authorize } from './fcm.js';
import { pushAlerts } from './push.js';
import type { PushSettings } from './settings.js';

async function sweep(db: Database, log: Log, authorize?: Authorize) {
  try {
    const sent = await sendDueNotifications(db);
    const alerts = authorize ? await pushAlerts(db, log, authorize) : { succeeded: 0, failed: 0 };
    return { succeeded: sent + alerts.succeeded, failed: alerts.failed };
  } catch (error) {
    log({ level: 'error', msg: 'notification sweep failed', error: reasonOf(error) });
    return { succeeded: 0, failed: 1 };
  }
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
