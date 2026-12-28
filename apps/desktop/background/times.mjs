// Use elapsed time for the hour and local calendar time for the other choices.
export function choices(now) {
  const afternoon = new Date(now);
  afternoon.setHours(14, 0, 0, 0);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return [
    ['In 1 hour', now + 3600000],
    ['This afternoon', afternoon.getTime()],
    ['Tomorrow morning', tomorrow.getTime()],
  ].filter(([, at]) => at > now);
}
