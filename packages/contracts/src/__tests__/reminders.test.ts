import { expect, it } from 'vitest';
import { Reminders, RemindersBody } from '../index.js';

const previous = { enabled: true, daysBefore: [7, 1], daysAfter: [1, 7] };
const delivery = { notSent: 0, unsure: 0, problem: null };

it.each([true, false])('takes and returns the manager choice %s', (managers) => {
  const settings = { ...previous, managers };
  expect(RemindersBody.parse(settings)).toEqual(settings);
  expect(Reminders.parse({ ...settings, ...delivery })).toEqual({ ...settings, ...delivery });
});

it('refuses a missing or non-boolean manager choice instead of resetting it', () => {
  expect(RemindersBody.safeParse(previous).success).toBe(false);
  expect(RemindersBody.safeParse({ ...previous, managers: 'false' }).success).toBe(false);
  expect(Reminders.safeParse({ ...previous, ...delivery }).success).toBe(false);
});
