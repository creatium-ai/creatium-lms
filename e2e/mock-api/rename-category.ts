// PATCH /course-categories of the mock API.
import { oneSpelling, type Course, type RenameCategoryBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';

const LONGEST = 60;

const seen = (name: string): string => oneSpelling(name).toLowerCase();
// The mock has no two that only look the same, so one comparison does.
const same = (a: string | null, b: string): boolean => a !== null && seen(a) === seen(b);
const isName = (name: unknown): name is string =>
  typeof name === 'string' && name !== '' && name.length <= LONGEST;

const wrong = (path: string) => [{ path, message: 'mock' }];

/** Files the courses of `from` under `to`, or says why not: it asks before two become one. */
function file(courses: Course[], { from, to, merge = false }: RenameCategoryBody): Answer {
  const mine = courses.filter(({ category }) => same(category, from));
  const other = same(from, to) ? undefined : courses.find(({ category }) => same(category, to));
  if (mine.length === 0) {
    return failure('not_found');
  }
  if (other && !merge) {
    return failure('conflict', wrong('body.to'));
  }
  const category = other?.category ?? oneSpelling(to);
  for (const course of mine) {
    course.category = category;
  }
  return { status: 200, body: { category, courses: mine.length, merged: other !== undefined } };
}

export function renameCategory(courses: Course[], body: Partial<RenameCategoryBody>): Answer {
  const { from, to, merge } = body;
  if (!isName(from)) {
    return failure('validation_failed', wrong('body.from'));
  }
  return isName(to)
    ? file(courses, { from, to, merge })
    : failure('validation_failed', wrong('body.to'));
}
