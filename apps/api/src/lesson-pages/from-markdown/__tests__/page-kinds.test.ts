import { type PageBlock, PageDocInput, type PageInline } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { li, p, text, ul } from '../../markdown/__tests__/forms.js';
import { pageBlocks } from '../../markdown/blocks.js';
import { blocksOf, problemsOf } from './read.js';

const PICTURE = 'a3f1c2d4-0000-4000-8000-000000000001';
const words = (mark: object): PageBlock =>
  p({ type: 'text', text: 'word', marks: [mark] } as PageInline);

/** What the editor can make and Markdown can't say: one of each. */
const KINDS: [string, PageBlock][] = [
  [
    'a table',
    {
      type: 'table',
      content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(text('x'))] }] }],
    },
  ],
  ['a note', { type: 'note', content: [p(text('x'))] }],
  [
    'a fold-out',
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'More' }] },
        { type: 'detailsContent', content: [p(text('x'))] },
      ],
    },
  ],
  ['a button', { type: 'button', attrs: { label: 'Go', url: 'https://e.org/' } }],
  ['a list of the headings', { type: 'contents' }],
  ['another site', { type: 'embed', attrs: { url: 'https://e.org/', title: 'Map' } }],
  [
    'a picture with a caption',
    { type: 'image', attrs: { pictureId: PICTURE, alt: '', caption: 'x' } },
  ],
  ['an equation', p({ type: 'math', attrs: { tex: 'x^2' } })],
  ['a footnote', p(text('a'), { type: 'footnote', attrs: { text: 'x' } })],
  ['words struck out', words({ type: 'strike' })],
  ['code in a line', words({ type: 'code' })],
  ['words in a color', words({ type: 'color', attrs: { color: 'main' } })],
  ['large words', words({ type: 'size', attrs: { size: 'large' } })],
  ['a color in a list', ul(li(words({ type: 'highlight', attrs: { color: 'accent' } }) as never))],
];

describe('each kind a page can hold beyond Markdown', () => {
  it.each(KINDS)(
    '%s stays when the words around it change, and is missed when it goes',
    (_, kind) => {
      const old = [p(text('before')), kind];
      expect(PageDocInput.safeParse({ type: 'doc', content: old }).success).toBe(true);
      const shown = pageBlocks({ content: old }).join('\n\n');
      expect(blocksOf(shown.replace('before', 'after'), old)).toEqual([p(text('after')), kind]);
      expect(problemsOf('after', old)[0]).toMatch(/block 2 .*missing/);
    },
  );
});
