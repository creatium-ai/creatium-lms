import { count as countOf } from './audit-people.js';

/** A category has no id and no row of its own: its names are all there is to record. */
export type CategoryRenamed = { category: string; previousCategory: string; courses: string };
const MAX_CATEGORY = 60;

function categoryName(value: unknown): string {
  if (typeof value !== 'string' || value === '' || [...value].length > MAX_CATEGORY) {
    throw new Error('audit: a category is recorded by its name');
  }
  return value;
}

export const categoryRenamed = (given: CategoryRenamed): CategoryRenamed => ({
  category: categoryName(given.category),
  previousCategory: categoryName(given.previousCategory),
  courses: countOf(given.courses),
});
