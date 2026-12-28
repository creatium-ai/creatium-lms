import { describe, expect, it, vi } from 'vitest';
import { type PageBlock } from '@open-lms/contracts';
import { docOf, docWithPart, type ReadPage } from '../page-text.js';

const p = (words: string): PageBlock => ({
  type: 'paragraph',
  content: [{ type: 'text', text: words }],
});
/** Stands in for the reader of Markdown: a paragraph for each, and "bad" does not fit. */
const reader = () =>
  vi.fn<ReadPage>((markdown) =>
    markdown.includes('bad')
      ? { ok: false, problems: ['Line 1: bad', 'Line 3: bad'] }
      : { ok: true, blocks: markdown.split('\n\n').map(p) },
  );
const LONG = 'x'.repeat(60_000);
/** Read in three parts: the first two blocks, then one, then one. */
const PAGE = { type: 'doc', content: [p('Start'), p('Next'), p(`2${LONG}`), p(`3${LONG}`)] };
const PARTS = [
  { from: 0, nextBlock: 3 },
  { from: 3, nextBlock: null },
];

const words = (doc: { content: PageBlock[] }) =>
  doc.content.map((block) => JSON.stringify(block).match(/"text":"([^"]{1,6})/)?.[1]);

describe('the text of a new page', () => {
  it('is read with nothing before it', () => {
    const read = reader();
    expect(docOf('One\n\nTwo', read)).toEqual({ type: 'doc', content: [p('One'), p('Two')] });
    expect(read).toHaveBeenCalledWith('One\n\nTwo', []);
  });

  it('is refused with what does not fit, line by line', () => {
    expect(() => docOf('bad', reader())).toThrow(
      expect.objectContaining({
        code: 'validation_failed',
        details: [
          { path: 'markdown', message: 'Line 1: bad' },
          { path: 'markdown', message: 'Line 3: bad' },
        ],
      }),
    );
  });
});

describe('the text of a part of a page', () => {
  it('takes the place of that part, and the rest stays', () => {
    const read = reader();
    const [first, last] = PARTS;
    expect(words(docWithPart(PAGE, { ...first, markdown: 'A' }, read))).toEqual(['A', `3xxxxx`]);
    expect(read).toHaveBeenLastCalledWith('A', PAGE.content.slice(0, 3));
    const changed = docWithPart(PAGE, { ...last, markdown: 'A\n\nB' }, read);
    expect(words(changed)).toEqual(['Start', 'Next', '2xxxxx', 'A', 'B']);
    expect(read).toHaveBeenLastCalledWith('A\n\nB', PAGE.content.slice(3));
  });

  it.each([
    ['ends elsewhere', { from: 0, nextBlock: null }],
    ['starts at one end and ends at another', { from: 1, nextBlock: 2 }],
    ['starts after the end', { from: 4, nextBlock: null }],
    ['starts far after the end', { from: 40, nextBlock: null }],
  ])('is refused when it %s, so nothing unseen is lost', (_name, part) => {
    const read = reader();
    expect(() => docWithPart(PAGE, { ...part, markdown: 'A' }, read)).toThrow(/one part at a time/);
    expect(read).not.toHaveBeenCalled();
  });

  it('is refused when the page has something this version cannot save', () => {
    const page = { type: 'doc', content: [p('A'), { type: 'table', content: [] }] };
    const keep: ReadPage = (_markdown, old) => ({ ok: true, blocks: [...old] as PageBlock[] });
    const part = { from: 0, nextBlock: null, markdown: 'A' };
    expect(() => docWithPart(page, part, keep)).toThrow(/can only be changed in the LMS/);
  });

  it('writes an empty page', () => {
    const empty = { type: 'doc', content: [] };
    const part = { from: 0, nextBlock: null, markdown: 'A' };
    expect(words(docWithPart(empty, part, reader()))).toEqual(['A']);
  });
});
