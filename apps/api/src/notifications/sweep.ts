import {
  remindOfSessions,
  sendDueNotifications,
  settleSessions,
  type Database,
  type PhoneAlert,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import type { Log } from '../http/request-context.js';
import { jobSchedule } from '../jobs/track.js';
import { fcmClient } from './fcm.js';
import { pushAlerts } from './push.js';
import type { PushSettings } from './settings.js';

async function sweep(db: Database, log: Log) {
  let failed = 0;
  const onFailure = (error: unknown) => {
    failed += 1;
    log({ level: 'error', msg: 'notification sweep failed', error: reasonOf(error) });
  };
  // First, so that whoever is given a place hears of it in the same round.
  await settleSessions(db, onFailure).catch(onFailure);
  await remindOfSessions(db, onFailure).catch(onFailure);
  const succeeded = await sendDueNotifications(db, onFailure).catch((error: unknown) => {
    onFailure(error);
    return 0;
  });
  return { succeeded, failed };
}

export function startNotificationSweep(db: Database, log: Log, settings?: PushSettings) {
  const authorize = settings && fcmClient(settings);
  const remaining: PhoneAlert[] = [];
  let phones: Promise<void> | undefined;
  let stopping = false;
  const stop = jobSchedule({
    db,
    log,
    name: 'notifications',
    everyMs: 30_000,
    work: async () => {
      const counts = await sweep(db, log);
      if (authorize && !phones) {
        phones = pushAlerts(db, log, authorize, undefined, {
          remaining,
          stopping: () => stopping,
        }).then(() => {
          phones = undefined;
        });
      }
      return counts;
    },
  });
  return async () => {
    // The people of the next round wait for the next server instead of being cut off here.
    stopping = true;
    await stop();
    await phones;
  };
}
