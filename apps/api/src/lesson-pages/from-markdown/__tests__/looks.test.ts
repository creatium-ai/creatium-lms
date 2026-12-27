import { type LineLook, type PageBlock, type PageParagraph } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { check, li, p, tasks, text, ul } from '../../markdown/__tests__/forms.js';
import { pageBlocks } from '../../markdown/blocks.js';
import { blocksOf, problemsOf } from './read.js';

const line = (words: string, attrs?: LineLook): PageParagraph => ({
  ...p(text(words)),
  ...(attrs && { attrs }),
});
const CENTER: LineLook = { align: 'center' };
const WIDE: LineLook = { spacing: 'wide', indent: 2 };
const heading = (words: string, attrs: LineLook = {}): PageBlock => ({
  type: 'heading',
  attrs: { level: 2, ...attrs },
  content: [text(words)],
});
const shown = (blocks: readonly PageBlock[]) => pageBlocks({ content: blocks }).join('\n\n');

// The Markdown says nothing of where a line stands, so an assistant can't send it back.
describe('where a line stands', () => {
  const old = [
    heading('Steps', { align: 'end' }),
    line('one two three', CENTER),
    ul(li(line('in a list', WIDE)), li(line('plain'))),
    tasks(check(true, line('ticked', CENTER))),
    { type: 'blockquote' as const, content: [line('quoted', CENTER)] },
    line('last'),
  ];

  it('stays when the part is sent back as it was', () => {
    expect(blocksOf(shown(old), old)).toEqual(old);
  });

  it('stays on a line whose words change', () => {
    const markdown = shown(old)
      .replace('two', '**2**')
      .replace('in a list', 'in this list')
      .replace('ticked', 'done');
    expect(blocksOf(markdown, old)).toEqual([
      old[0],
      { ...p(text('one '), text('2', 'bold'), text(' three')), attrs: CENTER },
      ul(li(line('in this list', WIDE)), li(line('plain'))),
      tasks(check(true, line('done', CENTER))),
      ...old.slice(4),
    ]);
  });

  it('stays when every word changes, as in another language', () => {
    const page = [heading('Steps', CENTER), line('one'), line('two', WIDE)];
    expect(blocksOf('## Schritte\n\neins\n\nzwei', page)).toEqual([
      heading('Schritte', CENTER),
      line('eins'),
      line('zwei', WIDE),
    ]);
  });

  it('goes along with a line that moves', () => {
    const page = [line('a', CENTER), line('b'), line('c')];
    expect(blocksOf('b\n\nc\n\na', page)).toEqual([line('b'), line('c'), line('a', CENTER)]);
  });

  it('does not go to a new line, nor to those after one that was taken out', () => {
    const page = [line('a'), line('b', CENTER), line('c')];
    expect(blocksOf('a\n\nnew\n\nb\n\nc', page)).toEqual([
      line('a'),
      line('new'),
      line('b', CENTER),
      line('c'),
    ]);
    expect(blocksOf('a\n\nc', page)).toEqual([line('a'), line('c')]);
  });

  it('finds its line by the words when lines came in beside it', () => {
    const page = [line('Read the safety rules', CENTER), line('end')];
    expect(blocksOf('Hello there\n\nRead all the safety rules\n\nend', page)).toEqual([
      line('Hello there'),
      line('Read all the safety rules', CENTER),
      line('end'),
    ]);
  });

  it('keeps the order of lines that read the same', () => {
    const page = [line('same'), line('x'), line('same', CENTER)];
    expect(blocksOf('same\n\ny\n\nsame', page)).toEqual([
      line('same'),
      line('y'),
      line('same', CENTER),
    ]);
  });

  it('stays when a line becomes a heading', () => {
    expect(blocksOf('## a', [line('a', CENTER)])).toEqual([heading('a', CENTER)]);
  });

  it('is found on a page as long as it can be, without a wait', () => {
    const page = Array.from({ length: 1800 }, (_, at) => line(`word ${at}`, CENTER));
    const markdown = page.map((_, at) => `word next ${at}`).join('\n\n');
    const before = performance.now();
    expect(blocksOf(`first\n\n${markdown}`, page)).toHaveLength(1801);
    expect(performance.now() - before).toBeLessThan(1500);
  });

  it('counts in the length of the page', () => {
    const page = Array.from({ length: 2500 }, (_, at) => line(`w${at}`, CENTER));
    expect(problemsOf(shown(page), page)[0]).toMatch(/too long/);
  });
});
