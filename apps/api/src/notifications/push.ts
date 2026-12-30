import {
  claimPhoneAlerts,
  currentPhoneAlert,
  forgetRefusedDevice,
  releasePhoneAlerts,
  type Database,
  type PhoneAlert,
} from '@open-lms/db';
import type { Log } from '../http/request-context.js';
import type { Authorize } from './fcm.js';

type Send = Awaited<ReturnType<Authorize>>;
const parallel = 4;

interface Pass {
  deadline: number;
  now?: Date;
  untried: Map<string, PhoneAlert>;
  deferred: PhoneAlert[];
}

async function deliver(db: Database, send: Send, alert: PhoneAlert, pass: Pass) {
  const current = await currentPhoneAlert(db, alert, pass.now);
  if (!current) {
    return;
  }
  if (performance.now() >= pass.deadline) {
    pass.deferred.push(alert);
    return;
  }
  const { token, seenAt, count } = current;
  pass.untried.delete(alert.userId);
  // Never the title itself: the phone may have a new owner before it gets there.
  const result = await send(
    token,
    count === 1 ? '1 new notification' : `${count} new notifications`,
  );
  if (result === 'remove') {
    await forgetRefusedDevice(db, alert.deviceId, seenAt);
  }
  return result;
}

async function sendGroups(db: Database, send: Send, alerts: PhoneAlert[], pass: Pass) {
  let failed = 0;
  let succeeded = 0;
  for (let i = 0; i < alerts.length; i += parallel) {
    if (performance.now() >= pass.deadline) {
      pass.deferred.push(...alerts.slice(i));
      break;
    }
    const group = alerts.slice(i, i + parallel);
    const results = await Promise.allSettled(group.map((alert) => deliver(db, send, alert, pass)));
    for (const result of results) {
      if (result.status === 'rejected') {
        failed++;
      } else if (result.value === 'sent') {
        succeeded++;
      } else if (result.value) {
        failed++;
      }
    }
  }
  return { succeeded, failed };
}

interface Round {
  authorize: Authorize;
  deadline: number;
  now?: Date;
  remaining: PhoneAlert[];
}

async function sendRound(db: Database, { authorize, deadline, now, remaining }: Round) {
  let counts = { succeeded: 0, failed: 0 };
  try {
    const claimed = await claimPhoneAlerts(db, now);
    // A phone with a new alert does not also get the one that was left from before.
    const fresh = new Set(claimed.map((alert) => alert.deviceId));
    const alerts = [...remaining.filter((alert) => !fresh.has(alert.deviceId)), ...claimed];
    if (!alerts.length) {
      return counts;
    }
    const untried = new Map(claimed.map((alert) => [alert.userId, alert]));
    const pass: Pass = { deadline, now, untried, deferred: [] };
    if (performance.now() < deadline) {
      counts.failed = alerts.length;
      const send = await authorize();
      remaining.length = 0;
      counts = await sendGroups(db, send, alerts, pass);
      // Phones share a receipt. Resume only the other phones of an attempted owner here.
      remaining.push(...pass.deferred.filter((alert) => !untried.has(alert.userId)));
    }
    await releasePhoneAlerts(db, [...untried.values()]);
  } catch {
    counts.failed = Math.max(1, counts.failed);
  }
  return counts;
}

interface Sweep {
  /** What the last pass could not try, for the next one. */
  remaining?: PhoneAlert[];
  stopping?: () => boolean;
}

/** One round takes 40 people. It goes on while alerts get through, so a big company does not wait. */
export async function pushAlerts(
  db: Database,
  log: Log,
  authorize: Authorize,
  now?: Date,
  { remaining = [], stopping = () => false }: Sweep = {},
) {
  const total = { succeeded: 0, failed: 0 };
  const round = { authorize, deadline: performance.now() + 60_000, now, remaining };
  let going = true;
  while (going) {
    const { succeeded, failed } = await sendRound(db, round);
    total.succeeded += succeeded;
    total.failed += failed;
    going = succeeded > 0 && !stopping() && performance.now() < round.deadline;
  }
  if (total.failed) {
    log({ level: 'warn', msg: 'phone alerts failed', failed: total.failed });
  }
  return total;
}
