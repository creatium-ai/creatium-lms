import { expect, it } from 'vitest';
import { PICTURE_DEFAULTS, pictureSettings } from '../settings.js';

it('has defaults, and takes what an install sets', () => {
  expect(pictureSettings({ COURSE_PICTURE_MODEL: '' })).toEqual(PICTURE_DEFAULTS);
  const env = {
    COURSE_PICTURE_MODEL: 'gpt-image-2.6-flare',
    COURSE_PICTURE_QUALITY: 'low',
    COURSE_PICTURES_PER_DAY: '0',
  };
  expect(pictureSettings(env)).toEqual({
    model: 'gpt-image-2.6-flare',
    quality: 'low',
    perDay: 0,
  });
});

it.each([
  ['COURSE_PICTURE_MODEL', 'two words'],
  ['COURSE_PICTURE_QUALITY', 'max'],
  ['COURSE_PICTURES_PER_DAY', 'many'],
])('names %s when it cannot be used', (name, value) => {
  expect(() => pictureSettings({ [name]: value })).toThrow(name);
});
