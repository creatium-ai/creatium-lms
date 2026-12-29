import { randomUUID } from 'node:crypto';
import { siteAddress, webUrl } from '../address.mjs';
import { DEFAULTS, validOptions } from '../reminders/policy.mjs';
import { openSettings } from '../settings-file.mjs';
import { cleanName } from '../site-name.mjs';
import { pauseReminders } from './account.mjs';
import { signOut, snapshot } from './planner.mjs';
import { validId } from './reader.mjs';

export function newSite(address) {
  return { address, partition: randomUUID(), alarms: [] };
}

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

function restoreCourses(site, saved) {
  // Loading a snapshot must not discard courses that ended while the app was closed.
  const rows = saved.paused === undefined ? saved.rows : saved.paused?.rows;
  if (Array.isArray(rows)) {
    site.rows = snapshot(rows.filter(validDates), -Infinity);
  }
  if (saved.paused !== undefined || site.signedOut) {
    if (!validId(saved.paused?.id) || !site.rows) {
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

function restore(saved) {
  const data = fields(saved, { pause: timestamp, explained: boolean });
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

export function openStore(file, warn = () => {}) {
  const { data, save, backup, readOnly = false } = openSettings(file, restore);
  let warned = false;
  function remember() {
    if (readOnly) {
      return;
    }
    try {
      save(data);
    } catch {
      if (!warned) {
        warned = true;
        warn();
      }
    }
  }
  function queueRemoval(site) {
    const sites = data.sites.filter((entry) => entry !== site);
    const active = data.active === site.address ? undefined : data.active;
    const pendingDeletion = [...(data.pendingDeletion ?? []), site.partition];
    save({ ...data, sites, active, pendingDeletion });
    data.sites.splice(data.sites.indexOf(site), 1);
    Object.assign(data, { active, pendingDeletion });
  }
  return {
    data,
    recovered: Boolean(backup),
    backup,
    readOnly,
    commit: () => save(data),
    remember,
    queueRemoval,
  };
}

export async function clearPartition(store, id, session) {
  await session.closeAllConnections();
  await session.clearData();
  await session.clearAuthCache();
  const remaining = store.data.pendingDeletion.filter((entry) => entry !== id);
  store.data.pendingDeletion = remaining.length ? remaining : undefined;
  store.commit();
}
