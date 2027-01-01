const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = new Intl.DateTimeFormat('en-US', {
  ...{ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' },
  timeZone: 'UTC',
});

/** `2027-05-04`, in UTC. */
export const utcDay = (at: string | number): string => new Date(at).toISOString().slice(0, 10);

/** An event of whole days ends where the day after its last one starts. */
export const lastDayOf = (endsAt: string): string => utcDay(Date.parse(endsAt) - DAY_MS);
export const endAfter = (lastDay: string): string =>
  new Date(Date.parse(lastDay) + DAY_MS).toISOString();

/** "Tue, May 4, 2027", or with the last day too. They are the same days for every reader. */
export function daysText({ startsAt, endsAt }: { startsAt: string; endsAt: string }): string {
  const [first, last] = [startsAt, lastDayOf(endsAt)].map((day) => DAY.format(new Date(day)));
  return first === last ? `${first}` : `${first} to ${last}`;
}
