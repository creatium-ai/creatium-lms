import { describe, expect, it } from 'vitest';
import { wholeCharacters, withoutHalfCharacters } from '../whole-characters.js';

const HALF = '\ud83d';

describe('a text with half a character', () => {
  it.each(['', 'Ada', 'Smile 😀', 'می‌خواهم', '👩‍🚀'])('is not %j', (text) => {
    expect(wholeCharacters(text)).toBe(true);
    expect(withoutHalfCharacters(text)).toBe(text);
  });

  it.each([
    [`Ada ${HALF}`, 'Ada '],
    [`${HALF}Ada`, 'Ada'],
    [`A\ude00d${HALF}a`, 'Ada'],
    [`😀${HALF}`, '😀'],
    [HALF, ''],
  ])('is %j, which is %j without the halves', (text, whole) => {
    expect(wholeCharacters(text)).toBe(false);
    expect(withoutHalfCharacters(text)).toBe(whole);
  });
});
