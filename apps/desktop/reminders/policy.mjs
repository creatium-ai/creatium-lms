const ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY = 86400000;

export const DEFAULTS = Object.freeze({
  enabled: false,
  assigned: true,
  upcoming: true,
  overdue: false,
  quiet: true,
  start: '21:00',
  end: '08:00',
});

export function validOptions(value) {
  if (!value || !Object.keys(DEFAULTS).every((key) => typeof value[key] === typeof DEFAULTS[key])) {
    return false;
  }
  if (
    !TIME.test(value.start) ||
    !TIME.test(value.end) ||
    (value.quiet && value.start === value.end)
  ) {
    return false;
  }
  return value.assigned || value.upcoming || value.overdue;
}

export function isQuiet({ quiet, start, end }, now) {
  const time = new Date(now).toTimeString().slice(0, 5);
  const within = start < end ? time >= start && time < end : time >= start || time < end;
  return quiet && within;
}

// Match MyCourse on the learner API. Never trust a URL or notification text from a course.
export function available(item, now) {
  if (!item || !validId(item.enrolmentId) || !validId(item.course?.id)) {
    return false;
  }
  if (item.available !== true || item.ended || ['ended', 'completed'].includes(item.countedAs)) {
    return false;
  }
  return (
    ['not_started', 'in_progress'].includes(item.state) &&
    (!item.endsAt || Date.parse(item.endsAt) > now)
  );
}

function validId(id) {
  return typeof id === 'string' && ID.test(id);
}

function deadline(item, options, now) {
  const due = Date.parse(item.dueAt);
  if (!Number.isFinite(due)) {
    return null;
  }
  // The LMS displays due dates in UTC. Only quiet hours use this computer's local time.
  if (due <= now) {
    return options.overdue && now - due < DAY ? 'overdue' : null;
  }
  const days = Math.floor(due / DAY) - Math.floor(now / DAY);
  if (options.upcoming && [1, 3].includes(days)) {
    return days === 1 ? 'tomorrow' : 'soon';
  }
  return null;
}

const TEXT = {
  assigned: 'A new course is ready',
  tomorrow: 'A course is due tomorrow',
  soon: 'A course is due in 3 days',
  overdue: 'A course is overdue',
};

function notice(item, reason) {
  const key = [item.enrolmentId, reason];
  if (reason !== 'assigned') {
    key.push(item.dueAt);
  }
  return { key: key.join('/'), title: TEXT[reason], courseId: item.course.id };
}

export function upcoming(items, options, now, since) {
  const result = [];
  for (const item of items) {
    if (!available(item, now)) {
      continue;
    }
    const reason = deadline(item, options, now);
    if (reason) {
      result.push(notice(item, reason));
    }
    const enrolled = Date.parse(item.enrolledAt);
    if (options.assigned && enrolled > since && enrolled <= now) {
      result.push(notice(item, 'assigned'));
    }
  }
  return result;
}

export function summarize(events) {
  const ids = new Set(events.map(({ courseId }) => courseId));
  if (ids.size === 1) {
    return { title: events[0].title, path: '/courses/' + events[0].courseId };
  }
  return { title: ids.size + ' course updates', path: '/courses' };
}
