import { expect, it } from 'vitest';
import { daysText, endAfter, lastDayOf, utcDay } from '../event-time';

it('names the last day of an event, not the day after it', () => {
  const one = { startsAt: '2027-05-04T00:00:00.000Z', endsAt: '2027-05-05T00:00:00.000Z' };
  expect(daysText(one)).toBe('Tue, May 4, 2027');
  expect(daysText({ ...one, endsAt: '2027-05-07T00:00:00.000Z' })).toBe(
    'Tue, May 4, 2027 to Thu, May 6, 2027',
  );
});

it('goes from a last day to an end and back', () => {
  expect(endAfter('2027-12-31')).toBe('2028-01-01T00:00:00.000Z');
  expect(lastDayOf(endAfter('2027-12-31'))).toBe('2027-12-31');
  expect(utcDay('2027-05-04T23:59:00.000Z')).toBe('2027-05-04');
});
