import { siteAddress, webUrl } from '../address.mjs';
import { DEFAULTS, validOptions } from '../reminders/policy.mjs';
import { isColor } from '../look.mjs';
import { cleanName } from '../site-name.mjs';
import { pauseReminders, pauseUnverified } from './account.mjs';
import { signOut, snapshot } from './planner.mjs';
import { validId } from './reader.mjs';
const boolean = (value) => typeof value === 'boolean';
const count = (value) => Number.isSafeInteger(value) && value >= 0;
const timestamp = (value) => count(value) && value <= 8640000000000000;

function fields(source, checks) {
  const result = {};
  for (const [key, valid] of Object.entries(checks)) {
    if (valid(source?.[key])) {
      result[key] = source[key];
    }
  }
  return result;
}

function date(value) {
  return (
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function validDates(row) {
  return ['enrolledAt', 'dueAt', 'endsAt'].every((key) => row?.[key] === null || date(row?.[key]));
}

function noticeKey(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const parts = value.split('/', 4);
  if (!validId(parts[0])) {
    return false;
  }
  if (parts[1] === 'assigned') {
    return parts.length === 2;
  }
  if (parts[1] === 'personal') {
    return parts.length === 3 && /^\d+$/.test(parts[2]) && timestamp(Number(parts[2]));
  }
  return parts.length === 3 && ['soon', 'tomorrow', 'overdue'].includes(parts[1]) && date(parts[2]);
}

function reminders(site, saved) {
  site.alarms = [];
  if (Array.isArray(saved.alarms)) {
    for (const alarm of saved.alarms) {
      if (validId(alarm?.key) && timestamp(alarm.at)) {
        site.alarms.push({ key: alarm.key, at: alarm.at });
      }
    }
  }
  for (const key of ['seen', 'held']) {
    if (Array.isArray(saved[key])) {
      site[key] = saved[key].filter(noticeKey);
    }
  }
}

function foreignCourses(site, saved) {
  return site.homeId && [site.id, saved.paused?.id].some((id) => id && id !== site.homeId);
}

function restoreCourses(site, saved) {
  if (foreignCourses(site, saved)) {
    signOut(site);
    site.signInNeeded = false;
    return;
  }
  // Loading a snapshot must not discard courses that ended while the app was closed.
  const rows = saved.paused === undefined ? saved.rows : saved.paused?.rows;
  if (Array.isArray(rows)) {
    site.rows = snapshot(rows.filter(validDates), -Infinity);
  }
  if (saved.paused !== undefined || site.signedOut) {
    if (!validId(saved.paused?.id) || !site.rows) {
      pauseUnverified(site);
      signOut(site);
      return;
    }
    pauseReminders(site, saved.paused.id, site.rows);
    site.rows = [];
  }
}

function restoreDevices(site, saved) {
  const checks = { microphone: boolean, camera: boolean };
  if (saved.devices && typeof saved.devices === 'object' && !Array.isArray(saved.devices)) {
    site.devices = fields(saved.devices, checks);
  }
  for (const [origin, choices] of Object.entries(saved.toolDevices ?? {})) {
    const url = webUrl(origin);
    if (url?.origin === origin) {
      site.toolDevices ??= {};
      site.toolDevices[origin] = fields(choices, checks);
    }
  }
}

function restoreSite(saved) {
  const site = fields(saved, {
    publicName: boolean,
    color: isColor,
    name: (value) => typeof value === 'string' && cleanName(value) === value,
    id: validId,
    homeId: validId,
    signedOut: boolean,
    signInNeeded: boolean,
    failures: count,
    checked: timestamp,
    since: timestamp,
    next: timestamp,
    retryAt: timestamp,
  });
  site.address = saved.address;
  site.partition = saved.partition;
  restoreDevices(site, saved);
  if (validOptions(saved.options)) {
    site.options = Object.fromEntries(
      Object.keys(DEFAULTS).map((key) => [key, saved.options[key]]),
    );
  }
  reminders(site, saved);
  restoreCourses(site, saved);
  return site;
}

function validSite(site) {
  return (
    validId(site?.partition) &&
    Boolean(site.address) &&
    siteAddress(site.address) === site.address &&
    (site.homeId === undefined || validId(site.homeId)) &&
    (site.id === undefined || validId(site.id))
  );
}

function restorePending(data, ids, partitions) {
  if (Array.isArray(ids)) {
    const pending = ids.filter((id) => validId(id) && !partitions.has(id.toLowerCase()));
    if (pending.length) {
      data.pendingDeletion = [...new Set(pending)];
    }
  }
}

function restoreSize(saved, data) {
  if (Number.isInteger(saved?.size?.width) && Number.isInteger(saved.size.height)) {
    const { width, height } = saved.size;
    if (width >= 360 && height >= 260 && width <= 16384 && height <= 16384) {
      data.size = { width, height };
    }
  }
}

const version = 1;

export function upgrade(saved) {
  if (!Array.isArray(saved?.sites) || saved.version === version) {
    return saved;
  }
  for (const site of saved.sites) {
    delete site?.homeId;
  }
  return { ...saved, version };
}

export function restore(saved) {
  const data = fields(saved, { pause: timestamp, explained: boolean, checkedDisk: boolean });
  data.version = version;
  restoreSize(saved, data);
  data.sites = [];
  const addresses = new Set();
  const partitions = new Set();
  for (const site of Array.isArray(saved?.sites) ? saved.sites : []) {
    if (
      !validSite(site) ||
      addresses.has(site.address) ||
      partitions.has(site.partition.toLowerCase())
    ) {
      continue;
    }
    addresses.add(site.address);
    partitions.add(site.partition.toLowerCase());
    data.sites.push(restoreSite(site));
  }
  if (addresses.has(saved?.active)) {
    data.active = saved.active;
  }
  restorePending(data, saved?.pendingDeletion, partitions);
  return data;
}
