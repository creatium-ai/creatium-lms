import { URL } from 'node:url';
import { endSession } from './account.mjs';
import { available, DEFAULTS, isQuiet, summarize, upcoming } from '../reminders/policy.mjs';

export const minute = 60000;
const day = 1440 * minute;
const reminderTitle = 'Course reminder';

/**
 * @param {number} now
 * @param {{ battery?: boolean, offline?: boolean, failures?: number }} power
 */
export function nextCheck(now, { battery, offline, failures = 0 }, random = Math.random) {
  const interval = Math.max(battery ? 30 : 15, offline ? 60 : 0, 15 * 2 ** Math.min(failures, 3));
  return now + interval * minute + Math.floor(random() * 2 * minute);
}

// Keep only fields needed by the clock. Never write course names, URLs or credentials.
export function snapshot(items, now) {
  const rows = [];
  for (const item of items) {
    if (!available(item, now)) {
      continue;
    }
    const { enrolmentId, enrolledAt, dueAt, endsAt, state } = item;
    rows.push({
      enrolmentId,
      state,
      available: true,
      course: { id: item.course.id },
      enrolledAt: date(enrolledAt),
      dueAt: date(dueAt),
      endsAt: date(endsAt),
    });
  }
  return rows;
}

function date(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function activeRows(site, now) {
  return (site.rows ?? []).filter((item) => available(item, now));
}

export function updateCourses(site, items, now) {
  const rows = site.paused?.rows ?? site.rows;
  const previous = new Map(rows?.map((row) => [row.enrolmentId, row.dueAt]));
  if (site.paused) {
    // Restoring course data requires a shared enrollment in the same LMS.
    const shared = items.some((item) => previous.has(item.enrolmentId));
    if (site.paused.id !== site.id || (previous.size && !shared)) {
      clearReminders(site);
    }
    delete site.paused;
  }
  site.rows = snapshot(items, now);
  const unchanged = site.rows.filter(
    (row) => row.dueAt && row.dueAt === previous.get(row.enrolmentId),
  );
  const dated = new Set(unchanged.map((row) => row.enrolmentId));
  site.alarms = (site.alarms ?? []).filter(({ key }) => dated.has(key));
}

export function setAlarm(site, key, at, now) {
  const item = activeRows(site, now).find((row) => row.enrolmentId === key && row.dueAt);
  if (!item || !Number.isSafeInteger(at) || at <= now || at >= Date.parse(item.endsAt)) {
    return false;
  }
  site.alarms = [...site.alarms.filter((alarm) => alarm.key !== key), { key, at }];
  return true;
}

export function configure(site, options, now) {
  if (!site.options?.enabled || !site.options.assigned) {
    site.since = now;
  }
  site.options = options;
  site.checked = now;
}

// While held or asleep a deadline can cross midnight. Prefer the current event.
// If its window has just passed, deliver one truthful catch-up instead of stale wording.
function deadlines(site, items, now) {
  if (!site.options?.enabled) {
    return [];
  }
  const { options, since, checked } = site;
  const events = upcoming(items, options, now, since);
  for (const item of items) {
    const due = Date.parse(item.dueAt);
    if (!Number.isFinite(due)) {
      continue;
    }
    const event = missed(item, options, checked, now, due);
    if (event) {
      events.push(event);
    }
  }
  return events;
}

function missed(item, options, checked, now, due) {
  if (due <= now && options.overdue) {
    if (due > checked && now - due >= day) {
      return upcoming([item], options, due, due)[0];
    }
    return;
  }
  const start = Math.floor(due / day) * day;
  for (const days of [1, 3]) {
    const at = start - days * day;
    if (options.upcoming && at > checked && now >= at + day) {
      const event = upcoming([item], options, at, at)[0];
      return { ...event, title: due <= now ? reminderTitle : 'A course is due soon' };
    }
  }
}

function personal(site, items, now) {
  const due = new Map(site.alarms?.filter(({ at }) => at <= now).map(({ key, at }) => [key, at]));
  site.alarms = site.alarms?.filter(({ at }) => at > now) ?? [];
  return items
    .filter((row) => due.has(row.enrolmentId))
    .map((row) => ({
      key: row.enrolmentId + '/personal/' + due.get(row.enrolmentId),
      courseId: row.course.id,
      title: reminderTitle,
    }));
}

function eligible(options, row, reason, due) {
  const preference = ['soon', 'tomorrow'].includes(reason) ? 'upcoming' : reason;
  return row && options[preference] && (!due || row.dueAt === due);
}

// Quiet hours can span the last minute of a UTC due day. Retain the key,
// then check both the enrollment and the due date before releasing it.
function pending(site, items, now, seen) {
  if (!site.options?.enabled) {
    return [];
  }
  const events = new Map(deadlines(site, items, now).map((event) => [event.key, event]));
  const byId = new Map(items.map((item) => [item.enrolmentId, item]));
  for (const key of site.held ?? []) {
    const [id, reason, due] = key.split('/');
    const row = byId.get(id);
    if (!events.has(key) && eligible(site.options, row, reason, due)) {
      events.set(key, { key, courseId: row.course.id, title: reminderTitle });
    }
  }
  return [...events.values()].filter(({ key }) => !seen.has(key));
}

function hold(site, fresh, now, quiet) {
  site.held = fresh.map(({ key }) => key);
  if (!quiet && (fresh.length || site.alarms?.some(({ at }) => at <= now))) {
    return { needsCheck: true };
  }
}

// The caller commits the changed ledger before handing a notification to the OS.
export function collect(site, now, pausedUntil = 0, verified, sites) {
  const quiet = now < pausedUntil || isQuiet(site.options ?? DEFAULTS, now);
  if (site.signInNeeded && !quiet) {
    site.signInNeeded = false;
    return { title: 'Sign in to your LMS to resume updates', signIn: true };
  }
  if (!site.id || site.paused) {
    return;
  }
  const items = activeRows(site, now);
  const fresh = pending(site, items, now, new Set(site.seen));
  // A saved schedule can trigger a check, but only a fresh read can release reminders.
  if (quiet || !verified) {
    return hold(site, fresh, now, quiet);
  }
  site.held = [];
  return release(site, items, now, fresh, sites);
}

// An enrollment from the signed-in course list identifies one learner and course.
// Compare only event keys from other saved paths on the same LMS.
function undelivered(site, sites, events) {
  const pending = new Map(events.map((event) => [event.key, event]));
  for (const other of sites) {
    if (
      other === site ||
      other.id !== site.id ||
      new URL(other.address).origin !== new URL(site.address).origin
    ) {
      continue;
    }
    for (const key of other.seen ?? []) {
      pending.delete(key);
    }
  }
  return [...pending.values()];
}

function release(site, items, now, fresh, sites = []) {
  const events = [...personal(site, items, now), ...fresh];
  if (events.length || now - site.checked >= day) {
    site.checked = now;
  }
  if (!events.length) {
    return;
  }
  site.seen = [...new Set([...(site.seen ?? []), ...events.map(({ key }) => key)])];
  const remaining = undelivered(site, sites, events);
  if (remaining.length) {
    return { ...summarize(remaining), ids: [...new Set(remaining.map((event) => event.courseId))] };
  }
}

export function signOut(site, expired = false) {
  endSession(site, expired);
  if (!site.paused) {
    clearReminders(site);
  }
}

function clearReminders(site) {
  site.alarms = [];
  site.seen = [];
  site.held = [];
  site.options = DEFAULTS;
  site.since = undefined;
  site.checked = undefined;
}
