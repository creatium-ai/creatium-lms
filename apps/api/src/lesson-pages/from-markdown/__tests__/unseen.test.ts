import { describe, expect, it } from 'vitest';
import { li, p, text, ul } from '../../markdown/__tests__/forms.js';
import { pageBlocks } from '../../markdown/blocks.js';
import { MAX_PART_LENGTH, partOf } from '../../markdown/part.js';
import { pageFromMarkdown } from '../page.js';
import { blocksOf, problemsOf } from './read.js';

const table = (words: string) => ({ type: 'table', content: [{ type: 'tableRow', words }] });
const TABLE = '[a table: not shown here, kept as it is]';
const red = { type: 'textColor', attrs: { color: 'red' } };
const colored = { type: 'paragraph', content: [{ type: 'text', text: 'red', marks: [red] }] };
const COLORED = 'red[a text color: not shown here, kept as it is]';
const PICTURE = 'a3f1c2d4-0000-4000-8000-000000000001';
const small = { type: 'image', attrs: { pictureId: PICTURE, alt: 'Door', size: 'small' } };
const a = p(text('a'));

const shown = (blocks: readonly unknown[]) =>
  partOf(pageBlocks({ type: 'doc', content: blocks }), 0).markdown;

describe('a part the assistant could not see', () => {
  it.each<[string, unknown]>([
    ['a kind this version does not know', table('x')],
    ['words in a color', colored],
    ['a picture with a size', small],
    ['a video without an address', { type: 'video', attrs: { url: '' } }],
    ['a list with a table in it', ul(li(a), li(table('x') as never))],
    ['a quote with a color in it', { type: 'blockquote', content: [a, colored] }],
    ['a heading with a color', { ...colored, type: 'heading', attrs: { level: 2 } }],
    ['a paragraph in the middle', { ...a, attrs: { textAlign: 'center' } }],
    ['a line with a color', { type: 'horizontalRule', attrs: { color: 'red' } }],
    ['an empty heading with a color', { type: 'heading', attrs: { level: 2, color: 'red' } }],
    ['a block that is too long to show', p(text('x'.repeat(MAX_PART_LENGTH + 1)))],
  ])('is put back as it was: %s', (_, block) => {
    const old = [p(text('before')), block, p(text('after'))];
    const blocks = blocksOf(shown(old).replace('before', 'new words'), old);
    expect(blocks).toEqual([p(text('new words')), block, p(text('after'))]);
    expect(blocks[1]).toBe(block);
  });

  it('can be moved, and is known however its list is written', () => {
    const list = ul(li(a), li(colored as never));
    expect(blocksOf(`* a\n* ${COLORED}\n\n${TABLE}\n\nb`, [a, table('x'), list])).toEqual([
      list,
      table('x'),
      p(text('b')),
    ]);
  });

  it('keeps the order of parts that read the same', () => {
    const old = [table('first'), a, table('second')];
    expect(blocksOf(`${TABLE}\n\n${TABLE}`, old)).toEqual([old[0], old[2]]);
  });

  it('is not asked about when nothing on the page is unseen', () => {
    expect(blocksOf('b', [a])).toEqual([p(text('b'))]);
  });

  it('is not mistaken for words of an author that look like a note', () => {
    const old = [p(text(TABLE))];
    expect(blocksOf(shown(old), old)).toEqual(old);
  });
});

describe('what would lose a part without a word', () => {
  it('is said when a note is missing, with the block it stood in', () => {
    const problems = problemsOf('a\n\nb', [a, table('x')]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^Line 3: .*block 2 .*missing/i);
    expect(problems[0]).toContain(TABLE);
  });

  it('is said when one of two that read the same is missing', () => {
    const problems = problemsOf(TABLE, [table('x'), a, table('y')]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/one of blocks 1, 3 .*missing/i);
  });

  it('is said when everything is taken out', () => {
    expect(problemsOf('', [table('x')])).toHaveLength(1);
  });

  it('is said for a note that is there twice', () => {
    const problems = problemsOf(`${TABLE}\n\n${TABLE}`, [table('x')]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^Line 3: .*more often than on the page/);
  });

  it('is said for a note that stands for nothing', () => {
    const problems = problemsOf(`a\n\n${TABLE}`, [a]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^Line 3: .*stands for nothing/);
  });

  it.each([
    ['words in a color', COLORED.replace('red', 'green'), colored],
    ['a note put within words', `See ${TABLE} here`, table('x')],
    ['a note put in a list', `- ${TABLE}`, table('x')],
    ['the description of a small picture', shown([small]).replace('Door', 'Gate'), small],
  ])('is said once, clearly, when it was changed: %s', (_, markdown, block) => {
    const problems = problemsOf(`a\n\n${markdown}`, [a, block]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^Line 3: /);
    expect(problems[0]).toMatch(
      /can be moved or left as it is, its words can only be changed in the LMS/,
    );
  });

  it('is said when only the note was taken off words in a color', () => {
    expect(problemsOf('red', [colored])[0]).toMatch(/block 1 .*missing/i);
  });

  it('is never a page', () => {
    expect(pageFromMarkdown('red', [colored]).ok).toBe(false);
  });
});
