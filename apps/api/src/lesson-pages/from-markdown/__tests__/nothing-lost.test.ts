import { PageDocInput } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { pageFromMarkdown } from '../page.js';
import { picker } from './made-up.js';

const PIECES = [
  ...['- ', '* ', '1. ', '2) ', '> ', '# ', '## ', '#### ', '  ', '    ', '\t', '---', '==='],
  ...['*', '**', '***', '_', '__', '++', '~~', '`', '```', '\\', '|', '|--|', '<', '>', '&amp;'],
  ...['[', ']', '(', ')', '![', '@[', '](https://e.org/', '[^1]: ', ' ', ' ', '\r\n'],
  ...Array.from({ length: 14 }, () => 'WORD'),
  ...Array.from({ length: 8 }, () => '\n'),
];

/** Signs in an order nobody would write, with a numbered word at every few of them. */
function scrambled(seed: number): { markdown: string; words: string[] } {
  const pick = picker(seed);
  const words: string[] = [];
  const pieces = Array.from({ length: 4 + pick(24) }, () => {
    const piece = PIECES[pick(PIECES.length)];
    if (piece !== 'WORD') {
      return piece;
    }
    words.push(`w${words.length}w`);
    return words.at(-1);
  });
  return { markdown: pieces.join(''), words };
}

describe('any text at all', () => {
  it('is refused, or has every word on the page, once and in order', () => {
    let pages = 0;
    for (let seed = 1; seed <= 20_000; seed += 1) {
      const { markdown, words } = scrambled(seed);
      const read = pageFromMarkdown(markdown, []);
      if (read.ok) {
        pages += 1;
        const kept = JSON.stringify(read.blocks).match(/w\d+w/g) ?? [];
        expect(kept, JSON.stringify(markdown)).toEqual(words);
        expect(PageDocInput.safeParse({ type: 'doc', content: read.blocks }).success).toBe(true);
      } else {
        expect(read.problems.length).toBeGreaterThan(0);
      }
    }
    // Enough of both, or this would prove nothing.
    expect(pages).toBeGreaterThan(2000);
    expect(pages).toBeLessThan(18_000);
  });
});
