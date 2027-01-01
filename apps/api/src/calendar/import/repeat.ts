import { type Budget } from './fault.js';
import { type Rule, type RuleDay } from './rule.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_DAYS = 7;

const weekdayOf = (day: number): number => new Date(day).getUTCDay();
const startOfDay = (clock: number): number => clock - (((clock % DAY_MS) + DAY_MS) % DAY_MS);

/** The days of a month, in order. `month` counts from 0 and can go on into later years. */
function daysOfMonth(year: number, month: number): number[] {
  const [from, to] = [Date.UTC(year, month, 1), Date.UTC(year, month + 1, 1)];
  return Array.from({ length: Math.round((to - from) / DAY_MS) }, (_, i) => from + i * DAY_MS);
}

/** Whether a day of a month is one of these, such as the 31st or the last. */
const isMonthDay = (wanted: readonly number[], index: number, length: number): boolean =>
  wanted.includes(index + 1) || wanted.includes(index - length);

/** Whether a day of a month is one of these, such as a Friday or the last Friday. */
const isRuleDay = (wanted: readonly RuleDay[], day: number, index: number, length: number) =>
  wanted.some(
    (one) =>
      one.day === weekdayOf(day) &&
      (one.nth === null ||
        one.nth === Math.floor(index / WEEK_DAYS) + 1 ||
        one.nth === -(Math.floor((length - 1 - index) / WEEK_DAYS) + 1)),
  );

/** The days of one month that a rule names. With none named, it is the day it started on. */
function inMonth({ days, monthDays }: Rule, year: number, month: number, start: Date): number[] {
  const all = daysOfMonth(year, month);
  const numbers = days.length + monthDays.length > 0 ? monthDays : [start.getUTCDate()];
  return all.filter(
    (day, index) =>
      (numbers.length === 0 || isMonthDay(numbers, index, all.length)) &&
      (days.length === 0 || isRuleDay(days, day, index, all.length)),
  );
}

function monthsOfYear({ months, monthDays }: Rule, start: Date): number[] {
  if (months.length > 0) {
    return [...new Set(months)].sort((a, b) => a - b).map((month) => month - 1);
  }
  return monthDays.length > 0 ? Array.from({ length: 12 }, (_, i) => i) : [start.getUTCMonth()];
}

const inMonths = ({ months }: Rule, day: number): boolean =>
  months.length === 0 || months.includes(new Date(day).getUTCMonth() + 1);

/** The days of the week that starts here. */
function inWeek(rule: Rule, week: number, start: number): number[] {
  const wanted = rule.days.length > 0 ? rule.days.map(({ day }) => day) : [weekdayOf(start)];
  return Array.from({ length: WEEK_DAYS }, (_, i) => week + i * DAY_MS).filter(
    (day) => wanted.includes(weekdayOf(day)) && inMonths(rule, day),
  );
}

function onDay(rule: Rule, day: number): number[] {
  const date = new Date(day);
  const month = daysOfMonth(date.getUTCFullYear(), date.getUTCMonth());
  const isOne =
    inMonths(rule, day) &&
    (rule.days.length === 0 || rule.days.some((one) => one.day === weekdayOf(day))) &&
    (rule.monthDays.length === 0 ||
      isMonthDay(rule.monthDays, date.getUTCDate() - 1, month.length));
  return isOne ? [day] : [];
}

/** Of the days of a month or a year only some, counted from its start or its end. */
const placed = ({ places }: Rule, days: number[]): number[] =>
  places.length === 0 ? days : days.filter((_, index) => isMonthDay(places, index, days.length));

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

/** The first turn worth a look. With a number of times, all of them have to be counted. */
function firstTurn({ count, every, interval }: Rule, start: number, from: number): number {
  const turns = Math.floor((from - start) / (TURN_DAYS[every] * interval * DAY_MS)) - 1;
  return count === null ? Math.max(0, turns) : 0;
}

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
  let counted = 1;
  for (let nth = firstTurn(rule, start, from); ; nth += 1) {
    budget.spend(TURN_DAYS[rule.every]);
    const turn = turnOf(rule, startDay, nth);
    if (turn.from > to || counted >= most) {
      return found;
    }
    const later = turn
      .days()
      .map((day) => day + ofDay)
      .filter((clock) => clock > start)
      .slice(0, most - counted);
    counted += later.length;
    found.push(...later.filter((clock) => clock >= from && clock <= to));
  }
}
