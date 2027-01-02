import { expect, it } from 'vitest';
import { CourseContentInput, ItemContentInput, UploadLessonFileQuery } from '../index.js';

const fileId = '3f1c7a52-9d0e-4b8a-8c11-2a5b6c7d8e9f';

it('takes an uploaded file as an item of a course, never as a whole course', () => {
  const content = { kind: 'file', fileId };
  expect(ItemContentInput.parse(content)).toEqual(content);
  expect(CourseContentInput.safeParse(content).success).toBe(false);
});

it('takes several files in one lesson, each of them once', () => {
  const others = Array.from({ length: 19 }, (_, at) => fileId.slice(0, -2) + String(at + 10));
  const content = { kind: 'file', fileId, moreFileIds: others };
  expect(ItemContentInput.parse(content)).toEqual(content);
  const isTaken = (moreFileIds: string[]) =>
    ItemContentInput.safeParse({ ...content, moreFileIds }).success;
  expect(isTaken([])).toBe(true);
  expect(isTaken([fileId.toUpperCase()])).toBe(false);
  expect(isTaken([...others, fileId.slice(0, -2) + '99'])).toBe(false);
});

it.each([
  ['an id that is not one', { fileId: 'a' }],
  ['no id', { fileId: undefined }],
  ['more than the id', { fileId, url: 'https://example.test/a.pdf' }],
])('refuses %s', (_, given) => {
  expect(ItemContentInput.safeParse({ kind: 'file', ...given }).success).toBe(false);
});

it('takes a name without a path', () => {
  expect(UploadLessonFileQuery.parse({ fileName: ' Rules.pdf ' })).toEqual({
    fileName: 'Rules.pdf',
  });
  for (const fileName of ['', ' ', '../a.pdf', 'a\\b.pdf', 'a\nb.pdf', 'a'.repeat(256)]) {
    expect(UploadLessonFileQuery.safeParse({ fileName }).success).toBe(false);
  }
});
