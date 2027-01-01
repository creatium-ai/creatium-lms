// @vitest-environment node
import { expect, it } from 'vitest';
import { openingDay } from '../opening-day';

const NOW = new Date('2027-01-01T20:00:00Z');
const NEW_YORK = 'America/New_York';
const KOLKATA = 'Asia/Kolkata';

it.each([
  ['a day this year', '2027-01-05T14:00:00Z', NEW_YORK, 'Jan 5'],
  ['a day in another year', '2028-01-05T14:00:00Z', NEW_YORK, 'Jan 5, 2028'],
  ['today, with its time', '2027-01-01T23:30:00Z', NEW_YORK, 'today at 6:30 PM'],
  ['tomorrow, with its time', '2027-01-02T14:00:00Z', NEW_YORK, 'tomorrow at 9:00 AM'],
  // In India it is the second of January already.
  ['the same moment by another clock', '2027-01-02T14:00:00Z', KOLKATA, 'today at 7:30 PM'],
  ['another day by another clock', '2027-01-05T20:00:00Z', KOLKATA, 'Jan 6'],
])('writes %s', (_what, iso, timeZone, text) => {
  expect(openingDay(iso, { now: NOW, timeZone }).replaceAll('\u202f', ' ')).toBe(text);
});

it('writes tomorrow over the end of a month and of a year', () => {
  const look = { now: new Date('2026-12-31T12:00:00Z'), timeZone: 'UTC' };
  expect(openingDay('2027-01-01T08:00:00Z', look)).toMatch(/^tomorrow at 8:00/);
});

it('writes the day first for authors, and no time where the clock is not known', () => {
  const look = { now: NOW, timeZone: 'UTC', plain: true };
  expect(openingDay('2027-01-05T14:00:00Z', { ...look, dayFirst: true })).toBe('5 Jan');
  expect(openingDay('2027-01-02T14:00:00Z', look)).toBe('Jan 2');
});
