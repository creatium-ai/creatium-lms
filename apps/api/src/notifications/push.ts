import {
  claimPhoneAlerts,
  currentDeviceToken,
  forgetRefusedDevice,
  type Database,
  type PhoneAlert,
} from '@open-lms/db';
import type { Log } from '../http/request-context.js';
import type { Authorize } from './fcm.js';

type Send = Awaited<ReturnType<Authorize>>;
const parallel = 4;

async function deliver(db: Database, send: Send, alert: PhoneAlert) {
  const { deviceId, count, title } = alert;
  const token = await currentDeviceToken(db, deviceId);
  if (!token) {
    return 'skipped';
  }
  const result = await send(token, count === 1 ? title : `${count} new notifications`);
  if (result === 'remove') {
    await forgetRefusedDevice(db, deviceId);
  }
  return result;
}

export async function pushAlerts(db: Database, log: Log, authorize: Authorize, now?: Date) {
  let failed = 0;
  let succeeded = 0;
  try {
    const alerts = await claimPhoneAlerts(db, now);
    if (!alerts.length) {
      return { succeeded, failed };
    }
    failed = alerts.length;
    const send = await authorize();
    for (let i = 0; i < alerts.length; i += parallel) {
      const group = alerts.slice(i, i + parallel);
      const results = await Promise.allSettled(group.map((alert) => deliver(db, send, alert)));
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value === 'sent') {
          succeeded++;
          failed--;
        } else if (result.status === 'fulfilled' && result.value === 'skipped') {
          failed--;
        }
      }
    }
  } catch {
    failed = Math.max(1, failed);
  }
  if (failed) {
    log({ level: 'warn', msg: 'phone alerts failed', failed });
  }
  return { succeeded, failed };
}
