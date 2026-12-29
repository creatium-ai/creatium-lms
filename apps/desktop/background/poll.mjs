import { minute, nextCheck } from './planner.mjs';

export function firstCheck(now, random = Math.random) {
  return now + 1 + Math.floor(random() * 5 * minute);
}

// A due reminder can bring a regular poll forward, but cannot shorten a retry delay.
function ready(site, now, first, due) {
  const company = site.id ?? site.homeId;
  if (!company || site.signedOut || now < first || now < site.retryAt) {
    return false;
  }
  return (site.next ?? 0) <= now || (due && !site.failures);
}

export function beginPoll({ site, actions, clock }, first, due) {
  const now = clock();
  if (!ready(site, now, first, due)) {
    return;
  }
  const power = actions.power();
  if (!power.offline || (site.next ?? 0) <= now) {
    site.next = nextCheck(now, power);
    actions.commit();
  }
  if (!power.offline) {
    return power;
  }
}

function retryTime(value, now) {
  if (typeof value !== 'string') {
    return 0;
  }
  const text = value.trim();
  if (!/^\d+$/.test(text) && !/^[a-z]+[ ,]/i.test(text)) {
    return 0;
  }
  const at = /^\d+$/.test(text) ? now + Number(text) * 1000 : Date.parse(text);
  return Number.isSafeInteger(at) && at > now && at <= 8640000000000000 ? at : 0;
}

export async function readForMonitor({ site, actions, clock }, automatic, current) {
  if (site.retryAt > clock()) {
    throw new Error('Course list unavailable');
  }
  try {
    return await actions.read(automatic);
  } catch (error) {
    if (!current()) {
      return null;
    }
    const retryAt = retryTime(error?.retryAfter, clock());
    if (retryAt) {
      site.retryAt = Math.max(site.retryAt ?? 0, retryAt);
      actions.commit();
    }
    throw error;
  }
}

export function defer(site, power, now) {
  site.failures = (site.failures ?? 0) + 1;
  site.next = Math.max(site.retryAt ?? 0, nextCheck(now, { ...power, failures: site.failures }));
}
