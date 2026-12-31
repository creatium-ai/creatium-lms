import { describe, expect, it } from 'vitest';
import { cutText, wholeCharacters } from '../whole-characters.js';

describe('whole characters', () => {
  it.each(['', 'Ropes', 'Übung 練習', '🧗', '👩‍🏫 teaches'])('are all there is in %j', (text) => {
    expect(wholeCharacters(text)).toBe(true);
  });

  it.each(['bad \ud83e end', 'bad \udd17 end', '\udd17\ud83e'])('are not all in %j', (text) => {
    expect(wholeCharacters(text)).toBe(false);
  });
});

describe('a text that is cut', () => {
  it.each([
    ['is as it was when it fits', 'ab🧗', 4, 'ab🧗'],
    ['ends before an emoji that does not fit', 'ab🧗', 3, 'ab'],
    ['keeps the one before it', '🧗🧗', 3, '🧗'],
    ['is as long as it may be', 'abcd', 3, 'abc'],
  ])('%s', (_, text, most, cut) => {
    expect(cutText(text, most)).toBe(cut);
  });
});
