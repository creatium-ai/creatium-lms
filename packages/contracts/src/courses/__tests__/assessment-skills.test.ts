import { expect, it } from 'vitest';
import { LibraryContentInput } from '../../library.js';
import { CourseContent, CourseContentInput, ItemContentInput } from '../content.js';

const id = crypto.randomUUID();
const url = 'https://example.test/check';
const link = { kind: 'link', url, completionRule: 'on_confirm' };
const tool = { kind: 'lti', url, toolId: crypto.randomUUID() };

it.each([link, tool])('only an assessment item can name skills ($kind)', (input) => {
  const assessment = { ...input, activity: 'assessment', skillIds: [id] };
  for (const schema of [ItemContentInput, LibraryContentInput, CourseContent]) {
    expect(schema.parse(assessment)).toEqual(assessment);
  }
  expect(CourseContentInput.safeParse(assessment).success).toBe(false);
  for (const schema of [ItemContentInput, LibraryContentInput]) {
    expect(schema.safeParse({ ...input, skillIds: [id] }).success).toBe(false);
    expect(schema.safeParse({ ...assessment, skillIds: [] }).success).toBe(true);
    for (const skillIds of [
      [id, id],
      ['invalid'],
      Array.from({ length: 101 }, () => crypto.randomUUID()),
    ]) {
      expect(schema.safeParse({ ...assessment, skillIds }).success).toBe(false);
    }
  }
});
