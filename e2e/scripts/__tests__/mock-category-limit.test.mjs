// The mock API lets a company have as many course categories as the real one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoriesToFill, categoryRefused } from '../../mock-api/category-limit.ts';

const full = (more = []) =>
  [...categoriesToFill([]), ...more].map((category, n) => ({ id: `course-${n}`, category }));

test('one more category is refused, and one in use is not', () => {
  const courses = full();
  assert.equal(categoryRefused(courses, 'New')?.status, 409);
  assert.equal(categoryRefused(courses, 'subject 7'), null);
  assert.equal(categoryRefused(courses.slice(1), 'New'), null);
});

test('the last course of a category may take a new name with it', () => {
  const courses = full();
  assert.equal(categoryRefused(courses, 'New', courses[0]), null);
});

test('a course that leaves others behind in its category may not', () => {
  const courses = full(['Subject 1']);
  assert.equal(categoryRefused(courses, 'New', courses[0])?.status, 409);
});
