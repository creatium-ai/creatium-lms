import { expect, it } from 'vitest';
import { copyTitle } from '../title.js';

const LONGEST = 200;
const FITS = LONGEST - 'Copy of '.length;

it('says what it is a copy of', () => {
  expect(copyTitle('Fire safety')).toBe('Copy of Fire safety');
});

it('is no longer than a title may be, and never ends in half a character', () => {
  expect(copyTitle('a'.repeat(LONGEST))).toBe(`Copy of ${'a'.repeat(FITS)}`);
  expect(copyTitle(`${'a'.repeat(FITS - 1)}🚒 and more`)).toBe(`Copy of ${'a'.repeat(FITS - 1)}`);
});
