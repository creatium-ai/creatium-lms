import { expect, it } from 'vitest';
import { hourLater, localOf, momentOf, zoneOptions } from '../zones';

const BERLIN = 'Europe/Berlin';

it('reads a time as the clocks of its zone show it, in summer and winter', () => {
  expect(momentOf('2027-05-04T10:00', BERLIN)).toBe('2027-05-04T08:00:00.000Z');
  expect(momentOf('2027-01-04T10:00', BERLIN)).toBe('2027-01-04T09:00:00.000Z');
  expect(localOf('2027-05-04T08:00:00.000Z', BERLIN)).toBe('2027-05-04T10:00');
});

it('knows no moment for a time the clocks skip, and takes the first of one that comes twice', () => {
  expect(momentOf('2027-03-28T02:30', BERLIN)).toBeNull();
  expect(momentOf('2027-10-31T02:30', BERLIN)).toBe('2027-10-31T00:30:00.000Z');
  expect(momentOf('tomorrow', BERLIN)).toBeNull();
});

it('goes an hour on, over midnight too', () => {
  expect(hourLater('2027-05-04T23:30')).toBe('2027-05-05T00:30');
  expect(hourLater('')).toBe('');
});

it('offers the zone that is needed once', () => {
  const values = zoneOptions(BERLIN).map(({ value }) => value);
  expect(values.filter((value) => value === BERLIN)).toHaveLength(1);
  expect(values).toContain('UTC');
});
