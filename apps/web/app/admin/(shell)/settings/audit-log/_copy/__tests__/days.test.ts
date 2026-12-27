import { describe, expect, it } from 'vitest';
import { byDay, dayName } from '../days';

// The reader's clock is the test machine's, so moments are built on it.
const here = (day: number, hour: number, year = 2026): string =>
  new Date(year, 11, day, hour).toISOString();
const NOW = new Date(2026, 11, 14, 0, 30);

describe('the name of a day', () => {
  it.each([
    ['Today', here(14, 0)],
    ['Yesterday', here(13, 23)],
    ['Yesterday', here(13, 0)],
    ['Saturday 12 December', here(12, 12)],
  ])('is %s for %s', (name, at) => {
    expect(dayName(at, NOW)).toBe(name);
  });

  it('has the year when it is not this one', () => {
    expect(dayName(here(31, 12, 2025), NOW)).toMatch(/^Wednesday,? 31 December 2025$/);
  });

  it('is a date in UTC while the reader\u2019s clock is not known', () => {
    expect(dayName('2026-12-13T23:59:59Z', null)).toMatch(/^Sunday,? 13 December 2026$/);
  });
});

describe('the records by day', () => {
  it('keeps their order and puts one day together', () => {
    const records = [here(14, 9), here(14, 1), here(12, 23)].map((at) => ({ at }));
    const days = byDay(records, 'reader');
    expect(days.map((day) => day.records.length)).toEqual([2, 1]);
    expect(days.flatMap((day) => day.records)).toEqual(records);
  });

  it('cuts at midnight UTC on the server', () => {
    const records = [{ at: '2026-12-14T00:00:00Z' }, { at: '2026-12-13T23:59:59.999999Z' }];
    expect(byDay(records, 'utc').map(({ key }) => key)).toEqual(['2026-12-14', '2026-12-13']);
  });

  it('is no days for no records', () => {
    expect(byDay([], 'utc')).toEqual([]);
  });
});
