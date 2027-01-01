import { expect, it } from 'vitest';
import { Reminders, RemindersBody } from '../index.js';

const days = { daysBefore: [7, 1], daysAfter: [1, 7] };
const both = { ...days, enabled: true, managers: true, completions: true };
const delivery = { notSent: 0, unsure: 0, problem: null };

it.each([
  [true, false],
  [false, true],
])('takes and returns the two manager choices %s and %s', (managers, completions) => {
  const settings = { ...both, managers, completions };
  expect(RemindersBody.parse(settings)).toEqual(settings);
  expect(Reminders.parse({ ...settings, ...delivery })).toEqual({ ...settings, ...delivery });
});

it.each(['managers', 'completions'])(
  'refuses a missing or non-boolean %s instead of resetting it',
  (key) => {
    const without = { ...both, [key]: undefined };
    expect(RemindersBody.safeParse(without).success).toBe(false);
    expect(RemindersBody.safeParse({ ...both, [key]: 'false' }).success).toBe(false);
    expect(Reminders.safeParse({ ...without, ...delivery }).success).toBe(false);
  },
);
