// PATCH /course-categories of the mock API.
import type { Course, RenameCategoryBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

const LONGEST = 60;

const same = (a: string | null, b: string): boolean => a?.toLowerCase() === b.toLowerCase();
const isName = (name: unknown): name is string =>
  typeof name === 'string' && name !== '' && name.length <= LONGEST;

const wrong = (path: string) => [{ path, message: 'mock' }];

/** As the API does: it asks before two categories become one, and keeps the spelling in use. */
export function renameCategory(courses: Course[], body: Partial<RenameCategoryBody>): Answer {
  const { from, to, merge = false } = body;
  if (!isName(from) || !isName(to)) {
    return failure('validation_failed', wrong(isName(from) ? 'body.to' : 'body.from'));
  }
  const mine = courses.filter(({ category }) => same(category, from));
  const other = same(from, to) ? undefined : courses.find(({ category }) => same(category, to));
  if (mine.length === 0) {
    return failure('not_found');
  }
  if (other && !merge) {
    return failure('conflict', wrong('body.to'));
  }
  const category = other?.category ?? to;
  for (const course of mine) {
    course.category = category;
  }
  return { status: 200, body: { category, courses: mine.length, merged: other !== undefined } };
}
