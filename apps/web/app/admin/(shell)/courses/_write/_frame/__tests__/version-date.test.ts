import { expect, it } from 'vitest';
import { versionDate } from '../version-date';

const today = new Date(2026, 11, 29, 8);

it.each([
  [new Date(2026, 11, 29, 15, 42), 'Today, 3:42 PM'],
  [new Date(2026, 11, 28, 9, 10), 'Yesterday, 9:10 AM'],
  [new Date(2026, 11, 24, 17, 5), 'Dec 24, 5:05 PM'],
  [new Date(2025, 11, 24, 0, 0), 'Dec 24, 2025, 12:00 AM'],
] as const)('uses the local date and time for %s', (date, expected) => {
  expect(versionDate(date.toISOString(), true, today)).toBe(expected);
});

it('uses the preceding calendar day across New Year and a date in the restored note', () => {
  const last = new Date(2025, 11, 31, 23, 55).toISOString();
  expect(versionDate(last, true, new Date(2026, 0, 1))).toBe('Yesterday, 11:55 PM');
  expect(versionDate(today.toISOString(), false, today)).toBe('Dec 29, 8:00 AM');
});
