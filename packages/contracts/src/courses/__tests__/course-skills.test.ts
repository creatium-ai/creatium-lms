import { expect, it } from 'vitest';
import { CourseSkillsEdit, SKILL_IDS_MAX } from '../index.js';

const one = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const ids = (count: number) =>
  Array.from({ length: count }, (_, n) => `0b8f6a0e-6a55-4d0e-9d55-${String(n).padStart(12, '0')}`);
const isTaken = (skillIds: unknown, was: unknown = []) =>
  CourseSkillsEdit.safeParse({ skillIds, was }).success;

it('takes each skill once, up to the most a course may have, with what the author saw', () => {
  expect(isTaken([one])).toBe(true);
  expect(isTaken([], [one])).toBe(true);
  expect(isTaken(ids(SKILL_IDS_MAX))).toBe(true);
  expect(isTaken(ids(SKILL_IDS_MAX + 1))).toBe(false);
  expect(isTaken([one, one])).toBe(false);
  expect(isTaken(['negotiation'])).toBe(false);
  expect(CourseSkillsEdit.safeParse({ skillIds: [one] }).success).toBe(false);
});
