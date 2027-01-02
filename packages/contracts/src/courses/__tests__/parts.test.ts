import { expect, it } from 'vitest';
import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES } from '../modules.js';
import { AddCoursePartsBody } from '../parts.js';

const ID = 'AAAAAAAA-0000-4000-8000-000000000001';
const sent = { fromCourseId: ID, fromRevision: 2, revision: 0, wasPublished: false };
const ids = (count: number) => Array.from({ length: count }, () => ID);
const isTaken = (changes: object) => AddCoursePartsBody.safeParse({ ...sent, ...changes }).success;

it('takes modules, lessons or both, by ids in one spelling', () => {
  expect(AddCoursePartsBody.parse({ ...sent, itemIds: [ID] })).toEqual({
    ...sent,
    fromCourseId: ID.toLowerCase(),
    moduleIds: [],
    itemIds: [ID.toLowerCase()],
  });
  expect(isTaken({ moduleIds: [ID], itemIds: [ID] })).toBe(true);
});

it('refuses a body with nothing chosen, or more than a course holds', () => {
  expect(isTaken({})).toBe(false);
  expect(isTaken({ moduleIds: ids(MAX_COURSE_MODULES + 1) })).toBe(false);
  expect(isTaken({ itemIds: ids(MAX_COURSE_ITEMS + 1) })).toBe(false);
});

it('refuses a body without what the caller looked at', () => {
  for (const left of ['fromRevision', 'revision', 'wasPublished']) {
    expect(isTaken({ moduleIds: [ID], [left]: undefined })).toBe(false);
  }
  expect(isTaken({ moduleIds: [ID], hidden: true })).toBe(false);
});
