import { describe, expect, it } from 'vitest';
import { MAX_PART_LENGTH, partOf } from '../part.js';

const long = (length: number) => 'x'.repeat(length);

describe('one part of a page', () => {
  it('is the whole page when it fits, blocks apart by an empty line', () => {
    expect(partOf(['a', 'b'], 0)).toEqual({ markdown: 'a\n\nb', nextBlock: null });
    expect(partOf([], 0)).toEqual({ markdown: '', nextBlock: null });
  });

  it('fits exactly at the limit, and not one character over it', () => {
    const half = long(MAX_PART_LENGTH / 2 - 1);
    expect(partOf([half, half], 0)).toMatchObject({ nextBlock: null });
    expect(partOf([half, half + 'x'], 0)).toEqual({ markdown: half, nextBlock: 1 });
  });

  it('is read on from the next block until every one was given once', () => {
    const blocks = Array.from({ length: 9 }, (_, at) => `${at}${long(30_000)}`);
    const read: string[] = [];
    for (let from: number | null = 0; from !== null;) {
      const part = partOf(blocks, from);
      expect(part.markdown.length).toBeLessThanOrEqual(MAX_PART_LENGTH);
      read.push(...part.markdown.split('\n\n'));
      from = part.nextBlock;
    }
    expect(read).toEqual(blocks);
  });

  it('says so in place of one block that is too long by itself', () => {
    const part = partOf(['a', long(MAX_PART_LENGTH + 1), 'b'], 0);
    expect(part).toEqual({
      markdown: 'a\n\n[a block: too long to show here, kept as it is]\n\nb',
      nextBlock: null,
    });
  });

  it('is empty past the end', () => {
    expect(partOf(['a'], 7)).toEqual({ markdown: '', nextBlock: null });
  });
});
