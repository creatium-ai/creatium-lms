import type { PageBlock, PageDoc } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { changesIn } from '../version-diff';

const line = (text: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const page = (...lines: string[]): PageDoc => ({ type: 'doc', content: lines.map(line) });
/** The stretches in short: "=a", "-b" only in the version, "+c" only now. */
const SIGN = { both: '=', version: '-', now: '+' };
const short = (version: PageDoc, now: PageDoc) =>
  changesIn(version, now).map(
    ({ from, blocks }) => SIGN[from] + blocks.map((block) => JSON.stringify(block)).join(),
  );
const said = (sign: string, ...lines: string[]) =>
  sign + lines.map((text) => JSON.stringify(line(text))).join();

describe('what changed between two versions of a page', () => {
  it.each([
    ['nothing', page('a', 'b'), page('a', 'b'), [said('=', 'a', 'b')]],
    ['a part that came', page('a', 'c'), page('a', 'b', 'c'), ['=a', '+b', '=c']],
    ['a part that went', page('a', 'b', 'c'), page('a', 'c'), ['=a', '-b', '=c']],
    ['a part that was changed', page('a', 'b'), page('a', 'x'), ['=a', '-b', '+x']],
    ['the first page', page(), page('a'), ['+a']],
    ['an emptied page', page('a'), page(), ['-a']],
  ])('tells of %s', (_what, version, now, expected) => {
    const whole = expected.map((one) =>
      one.length === 2 ? said(one.slice(0, 1), one.slice(1)) : one,
    );
    expect(short(version, now)).toEqual(whole);
  });

  it('is nothing for two empty pages', () => {
    expect(changesIn(page(), page())).toEqual([]);
  });

  it('puts parts of one kind that follow each other together', () => {
    const found = changesIn(page('a', 'b', 'c'), page('c', 'd', 'e'));
    expect(found.map(({ from, blocks }) => [from, blocks.length])).toEqual([
      ['version', 2],
      ['both', 1],
      ['now', 2],
    ]);
  });

  it('does not take another order of the names in a part for a change', () => {
    const now: PageDoc = {
      type: 'doc',
      content: [{ content: [{ text: 'a', type: 'text' }], type: 'paragraph' }],
    };
    expect(changesIn(page('a'), now).map(({ from }) => from)).toEqual(['both']);
  });
});
