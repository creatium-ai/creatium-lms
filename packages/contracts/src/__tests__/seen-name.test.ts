import { describe, expect, it } from 'vitest';
import { CreateCourseBody } from '../courses/course.js';
import { CreatePathBody } from '../learning-paths/path.js';
import { canBeSeen } from '../seen-name.js';

describe('a name that can be seen', () => {
  // Joiners, joined emoji and direction marks belong in the names of people.
  it.each([
    'Ada',
    ' 7 ',
    '.',
    'علی\u200cرضا',
    '👩\u200d🚀',
    'דנה\u200f',
    '\u200bA',
    'é',
    '한',
    '😀\ufe0f',
  ])('is %j', (name) => {
    expect(canBeSeen(name)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['spaces of any kind', ' \u00a0\u2003\u3000'],
    ['a zero-width space', '\u200b'],
    ['joiners alone', '\u200c\u200d'],
    ['direction marks', '\u200e\u200f\u061c\u202e\u2069'],
    ['a byte order mark or a word joiner', '\ufeff\u2060'],
    ['a soft hyphen', '\u00ad'],
    ['the fillers of Hangul', '\u3164\u115f\uffa0'],
    ['the empty braille cell', '\u2800'],
    ['the look of an emoji without one', '\ufe0f'],
    ['tags', '\u{e0041}'],
    ['line breaks', '\n\t'],
    ['half an emoji', '\ud83d'],
    ['several of them', ' \u200b \u2060 '],
  ])('is not %s', (_, name) => {
    expect(canBeSeen(name)).toBe(false);
  });
});

// What is sent with a key, so that it is made once, is made all the same: its name is checked too.
it.each([
  ['course', CreateCourseBody],
  ['learning path', CreatePathBody],
])('refuses a new %s with a key and a name nobody can see', (_, body) => {
  const key = crypto.randomUUID();

  expect(body.safeParse({ title: 'Safety', key }).success).toBe(true);
  expect(body.safeParse({ title: '\u200b', key }).success).toBe(false);
});
