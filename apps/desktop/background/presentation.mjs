import { activeRows } from './planner.mjs';
import { available } from '../reminders/policy.mjs';
// These labels live only for the current verified read. Never persist course titles or cover paths.
export function reminderDetails(event, items, now) {
  if (event.ids?.length !== 1) {
    return {};
  }
  const item = items.find((row) => available(row, now) && row.course.id === event.ids[0]);
  if (!item) {
    return {};
  }
  return describe(item, event, now);
}

function describe(item, event, now) {
  const title = item.course.title?.trim();
  const due = Date.parse(item.dueAt);
  const today = Math.floor(due / 86400000) === Math.floor(now / 86400000);
  const detail = {
    action: item.state === 'in_progress' ? 'Continue' : 'Open',
    key: item.dueAt ? item.enrolmentId : undefined,
  };
  if (!title) {
    return detail;
  }
  if (due > now && today) {
    return { ...detail, title: title + ' is due today' };
  }
  if (event.title.startsWith('A course is ')) {
    return { ...detail, title: title + event.title.slice('A course'.length) };
  }
  return { ...detail, title };
}

export function scheduleRows(site, items, now) {
  const courses = new Map(items.map((item) => [item.enrolmentId, item.course]));
  const reminders = new Map(site.alarms.map(({ key, at }) => [key, at]));
  const dated = new Map(
    activeRows(site, now)
      .filter((row) => row.dueAt)
      .map((row) => [row.enrolmentId, row]),
  );
  return [...dated.values()]
    .map((item) => {
      const key = item.enrolmentId;
      const course = courses.get(key);
      return {
        key,
        title: course?.title || 'Untitled course',
        cover: course?.coverPhoto,
        due: Date.parse(item.dueAt),
        started: item.state === 'in_progress',
        reminder: reminders.get(key) ?? null,
      };
    })
    .sort((a, b) => a.due - b.due);
}

export async function visit(monitor, event, company, current) {
  if (event.signIn) {
    monitor.actions.open();
    return;
  }
  await monitor.actions.returnIfAway?.();
  const result = current() && (await monitor.refresh().catch(() => null));
  if (!current() || !result || result.id !== company) {
    return;
  }
  const accessible = new Set(
    activeRows(monitor.site, monitor.clock()).map((item) => item.course.id),
  );
  const ids = event.ids.filter((id) => accessible.has(id));
  if (ids.length) {
    monitor.actions.open(ids.length === 1 ? '/courses/' + ids[0] : '/courses', company);
  }
}
