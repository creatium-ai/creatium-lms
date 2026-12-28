import { expect, it } from 'vitest';
import { LessonReport } from '../lesson-report.js';
import { MAX_COURSE_ITEMS } from '../modules.js';

it('limits the report to the course size and whole, nonnegative counts', () => {
  const lesson = {
    id: '22222222-2222-4222-8222-222222222201',
    title: 'Introduction',
    moduleTitle: null,
    started: 1,
    finished: 0,
  };
  const items = Array(MAX_COURSE_ITEMS).fill(lesson);
  expect(LessonReport.safeParse({ items }).success).toBe(true);
  expect(LessonReport.safeParse({ items: [...items, lesson] }).success).toBe(false);
  for (const invalid of [{ started: -1 }, { finished: 0.5 }]) {
    expect(LessonReport.safeParse({ items: [{ ...lesson, ...invalid }] }).success).toBe(false);
  }
});
