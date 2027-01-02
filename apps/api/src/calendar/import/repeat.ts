import { type Budget } from './fault.js';
import { ruleDay, type Rule } from './rule.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;

const weekdayOf = (day: number): number => new Date(day).getUTCDay();
const startOfDay = (clock: number): number => clock - (((clock % DAY_MS) + DAY_MS) % DAY_MS);

const daysIn = (year: number, month: number): number =>
  Math.round((Date.UTC(year, month + 1, 1) - Date.UTC(year, month, 1)) / DAY_MS);

/** The days of a month, in order. `month` counts from 0 and can go on into later years. */
function daysOfMonth(year: number, month: number): number[] {
  const from = Date.UTC(year, month, 1);
  return Array.from({ length: daysIn(year, month) }, (_, i) => from + i * DAY_MS);
}

/** Whether a day of a month is one of these, such as the 31st or the last. */
const isMonthDay = (wanted: ReadonlySet<number>, index: number, length: number): boolean =>
  wanted.has(index + 1) || wanted.has(index - length);

/** Whether a day of a month is one of these, such as a Friday or the last Friday. */
function isRuleDay(wanted: ReadonlySet<number>, day: number, index: number, length: number) {
  const fromStart = Math.floor(index / WEEK_DAYS) + 1;
  const fromEnd = -(Math.floor((length - 1 - index) / WEEK_DAYS) + 1);
  return [0, fromStart, fromEnd].some((nth) => wanted.has(ruleDay(weekdayOf(day), nth)));
}

/** The days of one month that a rule names. With none named, it is the day it started on. */
function inMonth({ days, monthDays }: Rule, year: number, month: number, start: Date): number[] {
  const all = daysOfMonth(year, month);
  const numbers = days.size + monthDays.size > 0 ? monthDays : new Set([start.getUTCDate()]);
  return all.filter(
    (day, index) =>
      (numbers.size === 0 || isMonthDay(numbers, index, all.length)) &&
      (days.size === 0 || isRuleDay(days, day, index, all.length)),
  );
}

function monthsOfYear({ months, monthDays }: Rule, start: Date): number[] {
  if (months.size > 0) {
    return [...months].sort((a, b) => a - b).map((month) => month - 1);
  }
  return monthDays.size > 0 ? Array.from({ length: 12 }, (_, i) => i) : [start.getUTCMonth()];
}

const inMonths = ({ months }: Rule, day: number): boolean =>
  months.size === 0 || months.has(new Date(day).getUTCMonth() + 1);

/** The days of the week that starts here. */
function inWeek(rule: Rule, week: number, start: number): number[] {
  const wanted = rule.days.size > 0 ? rule.days : new Set([weekdayOf(start)]);
  return Array.from({ length: WEEK_DAYS }, (_, i) => week + i * DAY_MS).filter(
    (day) => wanted.has(weekdayOf(day)) && inMonths(rule, day),
  );
}

function onDay(rule: Rule, day: number): number[] {
  const date = new Date(day);
  const length = daysIn(date.getUTCFullYear(), date.getUTCMonth());
  const isOne =
    inMonths(rule, day) &&
    (rule.days.size === 0 || rule.days.has(weekdayOf(day))) &&
    (rule.monthDays.size === 0 || isMonthDay(rule.monthDays, date.getUTCDate() - 1, length));
  return isOne ? [day] : [];
}

/** Of the days of a month or a year only some, counted from its start or its end. */
const placed = ({ places }: Rule, days: number[]): number[] =>
  places.size === 0 ? days : days.filter((_, index) => isMonthDay(places, index, days.length));

interface Turn {
  /** The first day it can have. */
  from: number;
  days: () => number[];
}

/** What a rule names in its nth day, week, month or year, counted from its start. */
function turnOf(rule: Rule, startDay: number, nth: number): Turn {
  const start = new Date(startDay);
  const many = nth * rule.interval;
  const [year, month] = [start.getUTCFullYear(), start.getUTCMonth()];
  switch (rule.every) {
    case 'DAILY': {
      const day = startDay + many * DAY_MS;
      return { from: day, days: () => onDay(rule, day) };
    }
    case 'WEEKLY': {
      const into = (weekdayOf(startDay) - rule.weekStart + WEEK_DAYS) % WEEK_DAYS;
      const week = startDay + (many * WEEK_DAYS - into) * DAY_MS;
      return { from: week, days: () => inWeek(rule, week, startDay) };
    }
    case 'MONTHLY': {
      const from = Date.UTC(year, month + many, 1);
      const isOne = inMonths(rule, from);
      const days = () => (isOne ? placed(rule, inMonth(rule, year, month + many, start)) : []);
      return { from, days };
    }
    case 'YEARLY': {
      const months = monthsOfYear(rule, start);
      const days = () =>
        placed(
          rule,
          months.flatMap((one) => inMonth(rule, year + many, one, start)),
        );
      return { from: Date.UTC(year + many, 0, 1), days };
    }
  }
}

const TURN_DAYS = { DAILY: 1, WEEKLY: WEEK_DAYS, MONTHLY: 31, YEARLY: 366 } as const;

/** How often it is in each of its turns, where that is the same for all of them. */
function timesInTurn({ every, days, monthDays, months }: Rule): number | undefined {
  if (months.size + monthDays.size > 0) {
    return undefined;
  }
  if (every === 'WEEKLY') {
    return Math.max(1, days.size);
  }
  return every === 'DAILY' && days.size === 0 ? 1 : undefined;
}

/**
 * The first turn worth a look, and how often it was before. With a number of times all of them are
 * counted, one turn after another where they are not all alike.
 */
function firstTurn(rule: Rule, from: number, startDay: number, later: (nth: number) => number) {
  const length = TURN_DAYS[rule.every] * rule.interval * DAY_MS;
  const nth = Math.max(0, Math.floor((from - startDay) / length) - 1);
  const each = timesInTurn(rule);
  if (nth === 0 || rule.count === null) {
    return { nth, counted: 1 };
  }
  return each === undefined
    ? { nth: 0, counted: 1 }
    : { nth, counted: 1 + later(0) + (nth - 1) * each };
}

const sizeOf = ({ days, monthDays, months, places }: Rule): number =>
  days.size + monthDays.size + months.size + places.size;

export interface Window {
  /** No earlier than this, and no later than that. Both as clocks show them. */
  from: number;
  to: number;
}

/** When an event that starts here repeats, as clocks show it. The start is the first time. */
export function repeatsOf(
  rule: Rule,
  start: number,
  { from, to }: Window,
  budget: Budget,
): number[] {
  const startDay = startOfDay(start);
  const ofDay = start - startDay;
  const most = rule.count ?? Number.POSITIVE_INFINITY;
  const found = start >= from && start <= to ? [start] : [];
  const laterIn = ({ days }: Turn): number[] =>
    days()
      .map((day) => day + ofDay)
      .filter((clock) => clock > start);
  budget.spend(sizeOf(rule));
  const first = firstTurn(
    rule,
    from,
    startDay,
    (nth) => laterIn(turnOf(rule, startDay, nth)).length,
  );
  let { counted } = first;
  for (let { nth } = first; ; nth += 1) {
    budget.spend(TURN_DAYS[rule.every]);
    const turn = turnOf(rule, startDay, nth);
    if (turn.from > to || counted >= most) {
      return found;
    }
    const later = laterIn(turn).slice(0, most - counted);
    counted += later.length;
    found.push(...later.filter((clock) => clock >= from && clock <= to));
  }
}
