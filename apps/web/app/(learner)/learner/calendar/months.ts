import type { MyCalendarEntry } from '@open-lms/contracts';
import { daysText, lastDayOf } from '../../../_ui/event-time';

const LOCALE = 'en-US';
const UTC = 'UTC';
const isTimed = (entry: MyCalendarEntry) => entry.kind === 'event' && !entry.allDay;

const text = (day: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat(LOCALE, { ...options, timeZone: UTC }).format(new Date(day));

/** `2027-05-04`: the day it is in a zone at a moment. */
export function dayIn(at: string, timeZone: string): string {
  const options = { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  const parts = new Intl.DateTimeFormat(LOCALE, options).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Due dates and whole days are the same day for everyone. Only a time moves with the reader. */
function dayOf(entry: MyCalendarEntry, zone: string): string {
  if (entry.kind === 'due') {
    return entry.day;
  }
  return dayIn(entry.startsAt, entry.allDay ? UTC : zone);
}

const clock = (at: string, timeZone: string): string =>
  new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', timeZone }).format(
    new Date(at),
  );

/** When on its day it is, such as "3:00 PM to 4:00 PM". */
function timeOf(entry: MyCalendarEntry, zone: string, isLate: boolean): string {
  if (entry.kind === 'due') {
    return isLate ? `Was due ${text(entry.day, { month: 'short', day: 'numeric' })}` : 'Course due';
  }
  const { startsAt, endsAt } = entry;
  if (entry.allDay) {
    return dayIn(startsAt, UTC) === lastDayOf(endsAt) ? 'All day' : daysText(entry);
  }
  const lastDay = dayIn(endsAt, zone);
  const ends = clock(endsAt, zone);
  const isOneDay = lastDay === dayIn(startsAt, zone);
  const until = isOneDay ? ends : `${text(lastDay, { month: 'short', day: 'numeric' })}, ${ends}`;
  return `${clock(startsAt, zone)} to ${until}`;
}

export interface Row {
  entry: MyCalendarEntry;
  day: string;
  /** "Tue" and "4". */
  weekday: string;
  date: string;
  time: string;
}
export interface Month {
  name: string;
  rows: Row[];
}

export const OVERDUE = 'Overdue';

const orderOf = ({ entry, day }: Row): string =>
  entry.kind === 'event' && !entry.allDay ? `${day} ${entry.startsAt}` : day;

/**
 * One list by month, as it is for a reader in this zone: first what is overdue, then what is to
 * come. What began in a month before and goes on stands in the month it is now.
 */
export function monthsOf(
  items: readonly MyCalendarEntry[],
  { zone, today }: { zone: string; today: string },
): Month[] {
  const rows = items.map((entry): Row => {
    const day = dayOf(entry, zone);
    return {
      ...{ entry, day, time: timeOf(entry, zone, day < today) },
      weekday: text(day, { weekday: 'short' }),
      date: text(day, { day: 'numeric' }),
    };
  });
  const months = new Map<string, Row[]>();
  for (const row of rows.toSorted((a, b) => orderOf(a).localeCompare(orderOf(b), 'en'))) {
    const isLate = row.entry.kind === 'due' && row.day < today;
    const shown = row.day < today ? today : row.day;
    const name = isLate ? OVERDUE : text(shown, { month: 'long', year: 'numeric' });
    months.set(name, [...(months.get(name) ?? []), row]);
  }
  return [...months]
    .map(([name, its]) => ({ name, rows: its }))
    .toSorted((a, b) => Number(b.name === OVERDUE) - Number(a.name === OVERDUE));
}

/** Whether the reader has to know which zone the times are in. */
export const hasTimes = (items: readonly MyCalendarEntry[]): boolean => items.some(isTimed);
