/**
 * What the docs promise about days, written down from `docs/course-due-dates.md`, `analytics.md`,
 * `due-reminders.md`, `learning-paths.md` and `audit-log.md`, and from nothing the code does.
 *
 * - A day that was chosen, for a due date or the end of access, is that day everywhere. It ends at
 *   midnight UTC: until then nobody is late or shut out, and after it everybody is.
 * - A course marked as completed by hand is completed on the day the mark is for, everywhere.
 * - A month is a month in UTC, and a day of Analytics the 24 hours before it was read.
 */

/** The day that was chosen, for a due date and for the end of access. */
export const DAY = '2027-01-12';
export const DAY_BEFORE = '2027-01-11';
export const DAY_AFTER = '2027-01-13';
/** What the admin app sends for a day. */
export const endOf = (day: string): string => `${day}T23:59:59.000Z`;

/** The last moment of the day, and the first after it. */
export const LAST_MOMENT = `${DAY}T23:59:58.000Z`;
export const JUST_AFTER = `${DAY_AFTER}T00:00:01.000Z`;

/** A moment near midnight, and which day it is there and in UTC. */
export interface Night {
  zone: string;
  what: string;
  at: string;
  /** Today, where the admin is: the day they mark. */
  here: string;
  inUtc: string;
}

/** In the order of time. Each is within an hour of midnight where the company is. */
export const NIGHTS: readonly Night[] = [
  {
    zone: 'Pacific/Kiritimati',
    what: 'the first minutes of a year',
    at: '2026-12-31T10:05:00.000Z',
    here: '2027-01-01',
    inUtc: '2026-12-31',
  },
  {
    zone: 'Pacific/Auckland',
    what: 'the last minutes of a year',
    at: '2026-12-31T10:55:00.000Z',
    here: '2026-12-31',
    inUtc: '2026-12-31',
  },
  {
    zone: 'Pacific/Auckland',
    what: 'the first minutes of a year',
    at: '2026-12-31T11:05:00.000Z',
    here: '2027-01-01',
    inUtc: '2026-12-31',
  },
  {
    zone: 'Pacific/Honolulu',
    what: 'the last minutes of a year',
    at: '2027-01-01T09:55:00.000Z',
    here: '2026-12-31',
    inUtc: '2027-01-01',
  },
  {
    zone: 'Pacific/Honolulu',
    what: 'the first minutes of a year',
    at: '2027-01-01T10:05:00.000Z',
    here: '2027-01-01',
    inUtc: '2027-01-01',
  },
  {
    zone: 'America/New_York',
    what: 'the night before the clocks go forward',
    at: '2027-03-14T04:55:00.000Z',
    here: '2027-03-13',
    inUtc: '2027-03-14',
  },
  {
    zone: 'America/New_York',
    what: 'the night after the clocks went forward',
    at: '2027-03-15T03:55:00.000Z',
    here: '2027-03-14',
    inUtc: '2027-03-15',
  },
  {
    zone: 'America/New_York',
    what: 'the night before the clocks go back',
    at: '2027-11-07T03:55:00.000Z',
    here: '2027-11-06',
    inUtc: '2027-11-07',
  },
  {
    zone: 'America/New_York',
    what: 'the night after the clocks went back',
    at: '2027-11-08T04:55:00.000Z',
    here: '2027-11-07',
    inUtc: '2027-11-08',
  },
];

export const nameOf = ({ what, zone }: Night): string => `${what} in ${zone}`;
export const dayOf = (moment: string): string => moment.slice(0, 'YYYY-MM-DD'.length);
