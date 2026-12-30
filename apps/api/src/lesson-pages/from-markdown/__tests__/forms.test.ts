import { type PageBlock, PageDoc, PageDocInput } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import {
  br,
  ESCAPED,
  FORMS,
  li,
  link,
  ol,
  p,
  SIDE_BY_SIDE,
  text,
  ul,
} from '../../markdown/__tests__/forms.js';
import { pageBlocks } from '../../markdown/blocks.js';
import { madeUpPage } from './made-up.js';
import { blocksOf } from './read.js';

const written = (blocks: readonly unknown[]) =>
  pageBlocks({ type: 'doc', content: blocks }).join('\n\n');
const heading = (...content: ReturnType<typeof text>[]): PageBlock => ({
  type: 'heading',
  attrs: { level: 2 },
  content,
});

describe('what the writer writes', () => {
  it.each(FORMS)('reads back $name', ({ block, markdown }) => {
    expect(blocksOf(markdown)).toEqual([block]);
  });

  it.each(SIDE_BY_SIDE)('reads back blocks side by side: $name', ({ blocks, markdown }) => {
    expect(blocksOf(markdown)).toEqual(blocks);
  });

  it('reads back every form on one page', () => {
    const blocks = FORMS.map(({ block }) => block);
    expect(blocksOf(written(blocks))).toEqual(blocks);
  });

  it.each(ESCAPED)('%s is still only text', (value, markdown) => {
    expect(blocksOf(markdown)).toEqual([p(text(value))]);
  });

  it.each<[string, PageBlock]>([
    ['a sign at the end of a heading', heading(text('Press #'))],
    ['only a sign in a heading', heading(text('#'))],
    ['a heading that ends in a break', heading(text('one'), br)],
    ['a backslash before a break', p(text('C:\\'), br, text('two'))],
    ['only breaks', p(br, br)],
    ['a break first', p(br, text('one'))],
    ['a mark on both sides of a break', p(text('a', 'bold'), br, text('b', 'bold'))],
    ['marks that overlap', p(text('a', 'bold', 'underline'), text('b', 'bold'), text('c'))],
    ['the other mark ends first', p(text('a', 'bold', 'underline'), text('b', 'underline'))],
    ['a mark around a quote sign', p(text('a'), text('"b"', 'bold'), text('c'))],
    ['two links side by side', p(link('a', 'https://e.org/a'), link('b', 'https://e.org/b'))],
    ['a link right after a sign', p(text('Wow!'), link('x', 'https://e.org/'))],
    ['a link after an at sign', p(text('@'), link('video', 'https://e.org/'))],
    ['a no-break space', p(text('\u00a0'))],
    ['a list first in an item', ul(li(ul(li(p(text('a')))), p(text('b'))))],
    ['an empty item', ul(li({ type: 'paragraph' }), li(p(text('b'))))],
    ['a list under a break', ul(li(p(text('a'), br), ol(li(p(text('b'))))))],
    ['ten numbered items', ol(...Array.from({ length: 11 }, (_, at) => li(p(text(`n${at}`)))))],
  ])('reads back %s', (_, block) => {
    expect(PageDoc.safeParse({ type: 'doc', content: [block] }).success).toBe(true);
    expect(blocksOf(written([block]))).toEqual([block]);
  });

  it('keeps two quotes, and two lists of another kind, apart', () => {
    const quote = (value: string): PageBlock => ({
      type: 'blockquote',
      content: [p(text(value))],
    });
    const blocks = [quote('a'), quote('b'), ul(li(p(text('c')))), ol(li(p(text('d'))))];
    expect(blocksOf(written(blocks))).toEqual(blocks);
  });

  it('reads back 500 made-up pages', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const blocks = madeUpPage(seed);
      const doc = { type: 'doc', content: blocks };
      expect(PageDocInput.safeParse(doc).success, `page ${seed}`).toBe(true);
      expect(blocksOf(written(blocks)), `page ${seed}`).toEqual(blocks);
    }
  });
});
