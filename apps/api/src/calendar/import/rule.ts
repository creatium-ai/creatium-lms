/** The days of a week as RFC 5545 names them, from Sunday as JavaScript counts. */
const WEEK = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
const [MOST_BETWEEN, MOST_TIMES] = [1000, 100_000];

/** One number for `-1FR`, the last Friday, and for `FR`, every one of them: that is the 0th. */
export const ruleDay = (day: number, nth = 0): number => nth * WEEK.length + day;
const hasPlace = (day: number): boolean => day < 0 || day >= WEEK.length;

/** How an event repeats (RFC 5545, 3.3.10), as far as it is read here. */
export interface Rule {
  every: (typeof FREQUENCIES)[number];
  interval: number;
  count: number | null;
  /** As it is written, in the form of a time. */
  until: string | null;
  /** See `ruleDay`. */
  days: ReadonlySet<number>;
  monthDays: ReadonlySet<number>;
  months: ReadonlySet<number>;
  /** Which ones of a month or a year, once the others are known. `-1` is the last. */
  places: ReadonlySet<number>;
  weekStart: number;
}

const READ = new Set([
  ...['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'WKST'],
  ...['BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS'],
]);
const WHOLE = /^[+-]?\d{1,6}$/;
const DAY = /^([+-]?\d{1,2})?([A-Z]{2})$/;

/** A number from 1 to `most`, or from the end when `isFromEnd` allows it. */
function numberOf(text: string, most: number, isFromEnd = false): number {
  const number = WHOLE.test(text) ? Number(text) : 0;
  const size = isFromEnd ? Math.abs(number) : number;
  return size >= 1 && size <= most ? number : Number.NaN;
}

/** As many as there are different ones. A longer list is not one that a calendar app writes. */
const MOST = { days: 77, monthDays: 62, months: 12, places: 732 } as const;

/** What a list names, each once. */
function list(text: string | undefined, most: number, read: (one: string) => number) {
  const all = text ? text.split(',', most + 1) : [];
  return new Set(all.length > most ? [Number.NaN] : all.map(read));
}

function dayOf(text: string): number {
  const found = DAY.exec(text);
  const day = WEEK.indexOf(found?.[2] ?? '');
  const nth = found?.[1] === undefined ? 0 : numberOf(found[1], 5, true);
  return day < 0 ? Number.NaN : ruleDay(day, nth);
}

const isRead = ({ interval, count, weekStart, ...lists }: Rule): boolean =>
  !hasPlace(weekStart) &&
  ![
    ...[interval, count ?? 1, weekStart],
    ...[...lists.days, ...lists.months, ...lists.monthDays, ...lists.places],
  ].some((number) => Number.isNaN(number));

/** What each part means depends on how often it is. The rare mixes are not guessed at. */
function isUsual({ every, days, monthDays, months, places }: Rule): boolean {
  const isInMonths = every === 'MONTHLY' || every === 'YEARLY';
  const hasNth = [...days].some(hasPlace);
  return [
    isInMonths || (!hasNth && places.size === 0),
    every !== 'WEEKLY' || monthDays.size === 0,
    every !== 'YEARLY' || days.size === 0 || months.size > 0,
    !hasNth || monthDays.size === 0,
  ].every(Boolean);
}

/** Undefined for a rule that is broken, or that says something not read here. */
export function ruleOf(value: string): Rule | undefined {
  const parts = new Map(
    value
      .trim()
      .toUpperCase()
      .split(';')
      .filter(Boolean)
      .map((part) => part.split('=') as [string, string | undefined]),
  );
  const every = FREQUENCIES.find((one) => one === parts.get('FREQ'));
  if (!every || ![...parts.keys()].every((name) => READ.has(name))) {
    return undefined;
  }
  const count = parts.get('COUNT');
  const rule: Rule = {
    every,
    interval: numberOf(parts.get('INTERVAL') ?? '1', MOST_BETWEEN),
    count: count === undefined ? null : numberOf(count, MOST_TIMES),
    until: parts.get('UNTIL') ?? null,
    days: list(parts.get('BYDAY'), MOST.days, dayOf),
    monthDays: list(parts.get('BYMONTHDAY'), MOST.monthDays, (one) => numberOf(one, 31, true)),
    months: list(parts.get('BYMONTH'), MOST.months, (one) => numberOf(one, 12)),
    places: list(parts.get('BYSETPOS'), MOST.places, (one) => numberOf(one, 366, true)),
    weekStart: dayOf(parts.get('WKST') ?? 'MO'),
  };
  return isRead(rule) && isUsual(rule) ? rule : undefined;
}
