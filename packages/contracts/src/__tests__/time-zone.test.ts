import { expect, it } from 'vitest';
import { dayIn, MyTimeZone } from '../time-zone.js';

it.each([
  ['2026-01-01T20:30:00Z', 'Asia/Kolkata', '2026-01-02'],
  ['2026-01-01T20:30:00Z', 'Asia/Calcutta', '2026-01-02'],
  ['2026-01-01T01:00:00Z', 'America/New_York', '2025-12-31'],
  ['2026-03-01T04:59:59Z', 'America/New_York', '2026-02-28'],
  ['2026-01-01T20:30:00Z', null, '2026-01-01'],
  ['2026-01-01T20:30:00Z', 'West/Nowhere', '2026-01-01'],
])('%s in %s is %s', (at, zone, day) => {
  expect(dayIn(new Date(at), zone)).toBe(day);
});

it('takes a named zone and nothing beside it', () => {
  expect(MyTimeZone.safeParse({ timeZone: 'Asia/Kolkata' }).success).toBe(true);
  for (const input of [{ timeZone: '+05:30' }, { timeZone: 'UTC', userId: 'x' }, {}]) {
    expect(MyTimeZone.safeParse(input).success).toBe(false);
  }
});
