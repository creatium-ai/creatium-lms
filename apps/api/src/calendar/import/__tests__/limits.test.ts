import { afterEach, describe, expect, it, vi } from 'vitest';
import { Budget } from '../fault.js';
import { readCalendarFile } from '../read-file.js';
import { repeatsOf } from '../repeat.js';
import { ruleOf } from '../rule.js';

const now = new Date('2027-05-01T00:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const window = { from: now.getTime(), to: now.getTime() + 366 * DAY_MS };
const read = (...lines: string[]) =>
  readCalendarFile(['BEGIN:VCALENDAR', ...lines, 'END:VCALENDAR'].join('\r\n'), {
    ...{ ownZone: 'UTC', now },
  });
const event = (uid: number, ...lines: string[]) => [
  ...['BEGIN:VEVENT', `UID:${uid}`, 'SUMMARY:A', ...lines, 'END:VEVENT'],
];
const many = (text: string, count: number) => Array.from({ length: count }, () => text).join();

afterEach(() => vi.restoreAllMocks());

/** The days of a rule since 1900, and what it took to find them. */
function found(text: string) {
  const rule = ruleOf(text);
  const budget = new Budget();
  const starts = rule ? repeatsOf(rule, Date.UTC(1900, 0, 1), window, budget) : [];
  const days = starts.map((start) => new Date(start).toISOString().slice(0, 10));
  return { days, spent: budget.spent };
}

describe('a file has limits on its repeat rules', () => {
  it('counts what is said again once', () => {
    expect(ruleOf('FREQ=WEEKLY;BYDAY=MO,MO,TU')?.days.size).toBe(2);
    expect(ruleOf('FREQ=MONTHLY;BYMONTHDAY=1,+1,01,2')?.monthDays.size).toBe(2);
  });

  it.each([
    ['BYDAY', 'MO', 77],
    ['BYMONTHDAY', '1', 62],
    ['BYMONTH', '1', 12],
    ['BYSETPOS', '1', 732],
  ])('reads no longer list of %s than there are values', (name, value, most) => {
    const rule = (count: number) => `FREQ=MONTHLY;${name}=${many(value, count)}`;
    expect(ruleOf(rule(most))).toBeDefined();
    expect(ruleOf(rule(most + 1))).toBeUndefined();
  });

  it.each([
    // From January 1, 1900, a Monday.
    ['FREQ=DAILY;COUNT=46508', ['2027-05-01', '2027-05-02']],
    ['FREQ=WEEKLY;BYDAY=MO,WE;COUNT=13291', ['2027-05-03', '2027-05-05', '2027-05-10']],
    ['FREQ=WEEKLY;BYDAY=TU;COUNT=100', []],
  ])('starts near the days that are asked for: %s', (rule, days) => {
    const { spent, ...rest } = found(rule);
    expect(rest).toEqual({ days });
    expect(spent).toBeLessThan(100);
  });

  it('has the same days as when each of them is counted', () => {
    // A list of all months changes nothing, but has every turn counted.
    const months = ';BYMONTH=1,2,3,4,5,6,7,8,9,10,11,12';
    for (const rule of ['FREQ=DAILY;INTERVAL=3', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,SU,TH']) {
      for (const count of [9000, 10_000, 15_530]) {
        const text = `${rule};COUNT=${count}`;
        expect(found(text).days).toEqual(found(`${text}${months}`).days);
      }
    }
  });
});

it('lets other requests have their turn while a file is read', async () => {
  let turns = 0;
  let isReading = true;
  const other = (): void => {
    turns += 1;
    if (isReading) {
      setImmediate(other);
    }
  };
  setImmediate(other);
  await read(
    ...Array.from({ length: 200 }, (_, uid) => event(uid, 'DTSTART;VALUE=DATE:20270504')).flat(),
  );
  isReading = false;
  expect(turns).toBeGreaterThanOrEqual(199);
});

it('asks a time zone once for each day it needs, and reads time zones once per file', async () => {
  const asked = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts');
  const names = ['Europe/Berlin', 'EUROPE/BERLIN', 'europe/berlin'];
  const events = Array.from({ length: 300 }, (_, uid) =>
    event(uid, `DTSTART;TZID=${names[uid % 3]}:20270504T100000`, 'DURATION:PT1H'),
  );
  const { events: first } = await read(...events.flat());
  expect(first).toHaveLength(300);
  const calls = asked.mock.calls.length;
  expect(calls).toBeGreaterThan(0);
  expect(calls).toBeLessThanOrEqual(6);
  await read(...events.flat());
  expect(asked.mock.calls).toHaveLength(2 * calls);
});
