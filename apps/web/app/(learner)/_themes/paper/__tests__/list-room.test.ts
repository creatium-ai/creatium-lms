import { expect, it } from 'vitest';
import { roomFor } from '../list-room';

// The heading and the padding, then one row for each course.
const listOf = (courses: number): number => 58 + courses * 60;
const FOUR = listOf(4);
const TEN = listOf(10);

it.each([
  ['four courses, with room below', { top: 200, bottom: 240, height: 720 }, FOUR, false, 300],
  ['ten courses, with room below', { top: 200, bottom: 240, height: 900 }, TEN, false, 300],
  ['four courses near the bottom', { top: 480, bottom: 520, height: 720 }, FOUR, true, 300],
  ['ten courses near the bottom', { top: 660, bottom: 700, height: 900 }, TEN, true, 300],
  [
    'two courses that still fit below',
    { top: 460, bottom: 500, height: 720 },
    listOf(2),
    false,
    196,
  ],
  ['a short window, more room above', { top: 280, bottom: 320, height: 480 }, FOUR, true, 188],
  ['a short window, more room below', { top: 130, bottom: 170, height: 400 }, TEN, false, 206],
])('gives %s its place', (_, around, wanted, isAbove, room) => {
  expect(roomFor({ ...around, ceiling: 84, wanted })).toEqual({ isAbove, room });
});

it('never runs under the menu, nor off the top of a scrolled page', () => {
  const near = { top: 260, bottom: 300, height: 420, wanted: TEN };
  expect(roomFor({ ...near, ceiling: 84 }).room).toBe(168);
  expect(roomFor({ ...near, ceiling: -200 }).room).toBe(236);
});

it('keeps a height that shows a course where there is no room at all', () => {
  const tiny = { top: 100, bottom: 140, height: 200, ceiling: 84, wanted: TEN };
  expect(roomFor(tiny).room).toBe(120);
});
