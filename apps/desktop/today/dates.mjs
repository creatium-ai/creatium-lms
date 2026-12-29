const day = 86400000;
const date = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });

export function dueLabel(due, now) {
  const days = Math.floor(due / day) - Math.floor(now / day);
  if (due <= now) {
    return 'Overdue since ' + date.format(due);
  }
  if (!days) {
    return 'Due today';
  }
  if (days === 1) {
    return 'Due tomorrow';
  }
  if (days < 7) {
    return 'Due ' + weekday.format(due);
  }
  return 'Due ' + date.format(due);
}
