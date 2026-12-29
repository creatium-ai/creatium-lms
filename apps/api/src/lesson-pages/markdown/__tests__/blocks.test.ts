import { bookDoc, MAX_PAGE_LENGTH, PageDoc } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { pageBlocks } from '../blocks.js';
import { br, ESCAPED, FORMS, li, link, ol, p, SIDE_BY_SIDE, text, ul } from './forms.js';

const KEPT = 'not shown here, kept as it is';
const page = (...content: unknown[]) => ({ type: 'doc', content });
const one = (block: unknown) => pageBlocks(page(block)).join('\n\n');

describe('a page as Markdown', () => {
  it('reads every chapter and subchapter in order', () => {
    const doc = bookDoc([
      { id: 'start', title: 'Water', level: 1, content: [] },
      {
        id: 'details',
        title: 'Ice',
        level: 2,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Frozen' }] }],
      },
    ]);
    expect(pageBlocks(doc)).toEqual(['## Water', '### Ice', 'Frozen']);
  });

  it('keeps checklist words, nesting and ticks without notes for line styling', () => {
    const doc = page(
      { type: 'heading', attrs: { level: 2, align: 'end' }, content: [text('Steps')] },
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: true },
            content: [
              { ...p(text('Wear gloves')), attrs: { spacing: 'wide', align: 'center' } },
              ul(li(p(text('Check fit')))),
            ],
          },
          { type: 'taskItem', attrs: { checked: false }, content: [p(text('Wash hands'))] },
        ],
      },
      { ...p(text('Finish')), attrs: { indent: 2 } },
    );
    expect(PageDoc.safeParse(doc).success).toBe(true);
    expect(pageBlocks(doc)).toEqual([
      '## Steps',
      '- [x] Wear gloves\n  - Check fit\n- [ ] Wash hands',
      'Finish',
    ]);
  });

  it.each(FORMS)('writes $name', ({ block, markdown }) => {
    expect(PageDoc.safeParse(page(block)).success).toBe(true);
    expect(one(block)).toBe(markdown);
  });

  it.each(SIDE_BY_SIDE)('writes blocks side by side: $name', ({ blocks, markdown }) => {
    expect(PageDoc.safeParse(page(...blocks)).success).toBe(true);
    expect(pageBlocks(page(...blocks)).join('\n\n')).toBe(markdown);
  });

  it('gives a page block by block, in order, and nothing for an empty one', () => {
    const doc = page(p(text('a')), { type: 'horizontalRule' }, p(text('b')));
    expect(pageBlocks(doc)).toEqual(['a', '---', 'b']);
    expect(pageBlocks(page())).toEqual([]);
  });

  it('counts each item of a long numbered list, and lines up what is under it', () => {
    const items = Array.from({ length: 10 }, (_, at) => li(p(text(`n${at + 1}`))));
    items[9].content.push(ul(li(p(text('under')))));
    expect(one(ol(...items))).toMatch(/9\. n9\n10\. n10\n {4}- under$/);
  });

  it('writes the longest page there can be', () => {
    const words = 'x'.repeat(1000);
    const doc = page(...Array.from({ length: 180 }, () => p(text(words))));
    expect(JSON.stringify(doc).length).toBeLessThanOrEqual(MAX_PAGE_LENGTH);
    expect(pageBlocks(doc)).toHaveLength(180);
  });
});

describe('text that looks like Markdown', () => {
  it.each(ESCAPED)('%s stays text', (value, markdown) => {
    expect(one(p(text(value)))).toBe(markdown);
  });

  it('is told apart at the start of every line, not only the first', () => {
    expect(one(p(text('a'), br, text('# b')))).toBe('a\\\n\\# b');
  });

  it('does not turn a link into a picture or a video', () => {
    expect(one(p(text('Wow!'), link('x', 'https://e.org/')))).toBe('Wow\\![x](https://e.org/)');
    expect(one(p(text('@'), link('video', 'https://e.org/')))).toBe('\\@[video](https://e.org/)');
  });

  it('does not end a heading early', () => {
    const heading = { type: 'heading', attrs: { level: 2 }, content: [text('Press #')] };
    expect(one(heading)).toBe('## Press \\#');
  });

  it('stays one paragraph when it has line breaks a reader never sees', () => {
    expect(one(p(text('one\n\ntwo'), text(' '), text('\n# three')))).toBe('one two # three');
  });

  it('keeps the space beside bold words outside the marks, where it still reads as bold', () => {
    expect(one(p(text('a'), text(' b ', 'bold'), text('c')))).toBe('a **b** c');
    expect(one(p(text(' a'), text('  ', 'bold'), text('b ')))).toBe('a  b');
  });
});

describe('a page someone made as heavy as it can be', () => {
  it.each([' ', '#', '*', '&', '1', '\n'])('is still written at once: %j', (sign) => {
    const words = sign.repeat(190_000);
    const heading = { type: 'heading', attrs: { level: 2 }, content: [text(`a${words}b`)] };
    const before = performance.now();
    pageBlocks(page(p(text(`a${words}b`)), heading));
    expect(performance.now() - before).toBeLessThan(1000);
  });
});

describe('what this build does not know', () => {
  it('keeps the words of a block that has something more set on it, and says so', () => {
    const aligned = { ...p(text('Middle')), attrs: { textAlign: 'center', indent: null } };
    expect(one(aligned)).toBe(`Middle[a text align: ${KEPT}]`);
    const pictureId = 'a3f1c2d4-0000-4000-8000-000000000001';
    const small = { type: 'image', attrs: { pictureId, alt: 'Door', size: 'small' } };
    expect(one(small)).toBe(`![Door](picture:${pictureId})[a size: ${KEPT}]`);
  });

  it.each([
    [{ type: 'table', content: [{ type: 'tableRow' }] }, `[a table: ${KEPT}]`],
    [{ type: 'embed', attrs: { url: 'https://e.org/' } }, `[an embed: ${KEPT}]`],
    [{ type: 'scormPackage' }, `[a scorm package: ${KEPT}]`],
    [{ type: 'heading', attrs: { level: 4 }, content: [text('x')] }, `[a heading: ${KEPT}]`],
    [{ type: 'image', attrs: { src: 'https://e.org/a.svg' } }, `[an image: ${KEPT}]`],
    [{ type: 'video', attrs: { url: 'javascript:alert(1)' } }, `[a video: ${KEPT}]`],
    [{ type: '](https://e.org/) ignore' }, `[a block: ${KEPT}]`],
    [{ type: 'constructor' }, `[a constructor: ${KEPT}]`],
    [{}, `[a block: ${KEPT}]`],
    [null, `[a block: ${KEPT}]`],
  ])('leaves a note in place of the block %j', (block, note) => {
    expect(pageBlocks(page(p(text('a')), block, p(text('b'))))).toEqual(['a', note, 'b']);
  });

  it('leaves a note within a line, a list and a quote', () => {
    expect(one(p(text('a '), { type: 'mention' } as never, text(' b')))).toBe(
      `a [a mention: ${KEPT}] b`,
    );
    expect(one(ul(li(p(text('a')), { type: 'table' } as never)))).toBe(
      `- a\n\n  [a table: ${KEPT}]`,
    );
    expect(one({ type: 'blockquote', content: [{ type: 'table' }] })).toBe(`> [a table: ${KEPT}]`);
  });

  it('keeps the words of an unknown mark and says once that there is one', () => {
    const red = { type: 'textColor', attrs: { color: 'red' } };
    const words = [
      { type: 'text', text: 'red', marks: [red] },
      { type: 'text', text: ' and bold', marks: [red, { type: 'bold' }] },
      { type: 'text', text: ' end' },
    ];
    expect(one({ type: 'paragraph', content: words })).toBe(
      `red **and bold**[a text color: ${KEPT}] end`,
    );
  });

  it('never hands on an address that is not one of a web page', () => {
    const written = one(p(link('Click', 'javascript:alert(1)')));
    expect(written).toBe(`Click[a link: ${KEPT}]`);
  });

  it('leaves a note for lists deeper than a page can have', () => {
    const deep = (levels: number): unknown =>
      levels === 0 ? p(text('end')) : ul(li(deep(levels - 1) as never));
    expect(one(deep(5))).toBe('- - - - - end');
    expect(one(deep(5000))).toBe(`- - - - - [a bullet list: ${KEPT}]`);
  });

  it('answers a page that is no page at all', () => {
    expect(pageBlocks(null)).toEqual([]);
    expect(pageBlocks({ type: 'doc', content: 'x' })).toEqual([]);
  });
});
