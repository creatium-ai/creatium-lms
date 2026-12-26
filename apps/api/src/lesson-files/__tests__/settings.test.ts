import { expect, it } from 'vitest';
import { lessonFileMaxBytes } from '../settings.js';

const MIB = 1024 ** 2;

it('takes 100 MB unless the install says otherwise', () => {
  expect(lessonFileMaxBytes()).toBe(100 * MIB);
  expect(lessonFileMaxBytes({ LESSON_FILE_MAX_MB: '' })).toBe(100 * MIB);
  expect(lessonFileMaxBytes({ LESSON_FILE_MAX_MB: '1024' })).toBe(1024 * MIB);
});

it.each(['0', '-1', '1.5', 'ten', '1025'])('refuses to start with %s', (LESSON_FILE_MAX_MB) => {
  expect(() => lessonFileMaxBytes({ LESSON_FILE_MAX_MB })).toThrow('LESSON_FILE_MAX_MB must be');
});
