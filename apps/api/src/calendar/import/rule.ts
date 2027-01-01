/** The days of a week as RFC 5545 names them, from Sunday as JavaScript counts. */
const WEEK = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
const [MOST_BETWEEN, MOST_TIMES] = [1000, 100_000];

/** `-1FR`: the last Friday. Every one of them without a number. */
export interface RuleDay {
  day: number;
  nth: number | null;
}

/** How an event repeats (RFC 5545, 3.3.10), as far as it is read here. */
export interface Rule {
  every: (typeof FREQUENCIES)[number];
  interval: number;
  count: number | null;
  /** As it is written, in the form of a time. */
  until: string | null;
  days: RuleDay[];
  monthDays: number[];
  months: number[];
  /** Which ones of a month or a year, once the others are known. `-1` is the last. */
  places: number[];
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

const list = (text: string | undefined): string[] => (text ? text.split(',') : []);

function dayOf(text: string): RuleDay {
  const found = DAY.exec(text);
  const day = WEEK.indexOf(found?.[2] ?? '');
  const nth = found?.[1] === undefined ? null : numberOf(found[1], 5, true);
  return { day: day < 0 ? Number.NaN : day, nth };
}

const isRead = ({ interval, count, weekStart, ...lists }: Rule): boolean =>
  ![
    ...[interval, count ?? 1, weekStart, ...lists.months, ...lists.monthDays, ...lists.places],
    ...lists.days.flatMap(({ day, nth }) => [day, nth ?? 1]),
  ].some((number) => Number.isNaN(number));

/** What each part means depends on how often it is. The rare mixes are not guessed at. */
function isUsual({ every, days, monthDays, months, places }: Rule): boolean {
  const isInMonths = every === 'MONTHLY' || every === 'YEARLY';
  const hasNth = days.some(({ nth }) => nth !== null);
  return [
    isInMonths || (!hasNth && places.length === 0),
    every !== 'WEEKLY' || monthDays.length === 0,
    every !== 'YEARLY' || days.length === 0 || months.length > 0,
    !hasNth || monthDays.length === 0,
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
    days: list(parts.get('BYDAY')).map(dayOf),
    monthDays: list(parts.get('BYMONTHDAY')).map((one) => numberOf(one, 31, true)),
    months: list(parts.get('BYMONTH')).map((one) => numberOf(one, 12)),
    places: list(parts.get('BYSETPOS')).map((one) => numberOf(one, 366, true)),
    weekStart: dayOf(parts.get('WKST') ?? 'MO').day,
  };
  return isRead(rule) && isUsual(rule) ? rule : undefined;
}
