// A company of the mock API that has as many course categories as it can.
import type { Course, ErrorBody } from '@open-lms/contracts';
import { type Answer } from './answers.ts';
import { BROKEN_REQUEST_ID } from './personas.ts';

const LIMIT = 200;
const FULL: ErrorBody = {
  error: {
    code: 'company_categories_limit',
    message: 'mock company_categories_limit: this text must never reach the page',
    limit: LIMIT,
    requestId: BROKEN_REQUEST_ID,
  },
};

const namesOf = (courses: readonly Course[]): Set<string> =>
  new Set(courses.flatMap(({ category }) => category?.toLowerCase() ?? []));

/**
 * Null when a course may be filed under it: there is room, or it is a category in use. `moved`: the
 * course that is filed under it from now on, which may be the last one of the category it leaves.
 */
export function categoryRefused(
  courses: readonly Course[],
  category: string | null | undefined,
  moved?: Course,
): Answer | null {
  const names = namesOf(courses);
  if (!category || names.has(category.toLowerCase())) {
    return null;
  }
  const staying = namesOf(courses.filter((course) => course !== moved));
  const isFull = staying.size + 1 > Math.max(names.size, LIMIT);
  return isFull ? { status: 409, body: FULL } : null;
}

/** The names of the categories that are missing until there is no room for another one. */
export const categoriesToFill = (courses: readonly Course[]): string[] =>
  Array.from({ length: LIMIT - namesOf(courses).size }, (_, n) => `Subject ${n + 1}`);
