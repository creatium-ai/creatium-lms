/** Whose calendar a day is on. The server does not know the reader's. */
export type Clock = 'reader' | 'utc';

const zoneOf = (clock: Clock): string | undefined => (clock === 'utc' ? 'UTC' : undefined);
const KEY = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
const NAME = { weekday: 'long', day: 'numeric', month: 'long' } as const;

/** "2026-12-14", the day of a moment. */
const dayOf = (at: Date, clock: Clock): string =>
  new Intl.DateTimeFormat('en-CA', { ...KEY, timeZone: zoneOf(clock) }).format(at);

const dayBefore = (now: Date): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

/** "Today", "Yesterday", "Monday 14 December", and the year when it is not this one. */
export function dayName(at: string, now: Date | null): string {
  const moment = new Date(at);
  if (now === null) {
    const words = { ...NAME, year: 'numeric', timeZone: 'UTC' } as const;
    return new Intl.DateTimeFormat('en-GB', words).format(moment);
  }
  const day = dayOf(moment, 'reader');
  if (day === dayOf(now, 'reader')) {
    return 'Today';
  }
  if (day === dayOf(dayBefore(now), 'reader')) {
    return 'Yesterday';
  }
  const isThisYear = moment.getFullYear() === now.getFullYear();
  const year = isThisYear ? undefined : ('numeric' as const);
  return new Intl.DateTimeFormat('en-GB', { ...NAME, year }).format(moment);
}

export interface Day<T> {
  /** The day itself, the same on every page that has a part of it. */
  key: string;
  /** The moment of its newest record. */
  at: string;
  records: T[];
}

/** The records, newest first as they come, with those of one day together. */
export function byDay<T extends { at: string }>(records: readonly T[], clock: Clock): Day<T>[] {
  const days = new Map<string, Day<T>>();
  records.forEach((record) => {
    const key = dayOf(new Date(record.at), clock);
    const day = days.get(key) ?? { key, at: record.at, records: [] };
    day.records.push(record);
    days.set(key, day);
  });
  return [...days.values()];
}
