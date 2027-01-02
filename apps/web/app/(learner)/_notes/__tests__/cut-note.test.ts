import { afterEach, describe, expect, it, vi } from 'vitest';
import { cutNote } from '../cut-note';

const parts = (text: string): string[] => {
  const [part, rest] = cutNote(text);
  return rest === '' ? [part] : [part, ...parts(rest)];
};
const lengths = (text: string) => parts(text).map(({ length }) => length);

afterEach(() => vi.unstubAllGlobals());

describe('a text for several notes', () => {
  it('stays one while it fits', () => {
    expect(cutNote('a'.repeat(2000))).toEqual(['a'.repeat(2000), '']);
  });

  it('is cut at the limit when it has no spaces', () => {
    expect(lengths('a'.repeat(2001))).toEqual([2000, 1]);
    expect(lengths('a'.repeat(4001))).toEqual([2000, 2000, 1]);
  });

  it('is cut after a word, and after a line when that leaves a long part', () => {
    const word = `${'a'.repeat(1500)} ${'b'.repeat(900)}`;
    expect(parts(word)).toEqual([`${'a'.repeat(1500)} `, 'b'.repeat(900)]);
    const line = `${'a'.repeat(1500)}\n${'b '.repeat(400)}`;
    expect(parts(line)).toEqual([`${'a'.repeat(1500)}\n`, 'b '.repeat(400)]);
    expect(lengths(`Title\n${'b '.repeat(1500)}`)).toEqual([2000, 1006]);
  });

  it.each([
    ['of two halves', '😀'],
    ['of several parts', '👩‍👩‍👧'],
    ['with a skin tone', '👍🏽'],
  ])('is never cut inside an emoji %s', (_what, emoji) => {
    const text = `a${emoji.repeat(1500)}`;
    const cut = parts(text);
    expect(cut.join('')).toBe(text);
    for (const part of cut) {
      expect(part.length).toBeLessThanOrEqual(2000);
      expect(part.replace(/^a/, '').replaceAll(emoji, '')).toBe('');
    }
  });

  it('keeps an emoji of two halves whole in a browser that knows no more', () => {
    vi.stubGlobal('Intl', {});
    expect(lengths(`a${'😀'.repeat(1000)}`)).toEqual([1999, 2]);
  });

  it('ends also when one character is longer than a note', () => {
    const text = `a${'\u0301'.repeat(4500)}`;
    expect(parts(text).join('')).toBe(text);
  });

  it('makes no note of blanks', () => {
    expect(parts(`${' '.repeat(2500)}end`)).toEqual(['end']);
  });
});
