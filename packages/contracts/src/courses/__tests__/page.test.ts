import { describe, expect, it } from 'vitest';
import {
  EMBED_HEIGHTS,
  MAX_LIST_DEPTH,
  MAX_PAGE_EMBEDS,
  MAX_PAGE_LENGTH,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  PageDoc,
  PageDocInput,
  PageDraft,
  PageDraftBody,
  pagePictures,
  type PageList,
} from '../page.js';

describe('a lesson suggestion', () => {
  it('takes just a short topic', () => {
    expect(PageDraftBody.parse({ topic: '  Clouds ' })).toEqual({ topic: 'Clouds' });
    for (const topic of [' ', 'a'.repeat(501), '\0']) {
      expect(PageDraftBody.safeParse({ topic }).success).toBe(false);
    }
    expect(PageDraftBody.safeParse({ topic: 'Clouds', model: 'other' }).success).toBe(false);
  });

  it('accepts a bounded list of paragraphs that the editor can save', () => {
    expect(PageDraft.safeParse({ paragraphs: ['First.', 'Second.'] }).success).toBe(true);
    for (const paragraphs of [[], [' '], ['a\0b'], ['a'.repeat(2001)], Array(41).fill('a')]) {
      expect(PageDraft.safeParse({ paragraphs }).success).toBe(false);
    }
  });
});

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const says = (text: string, marks?: unknown[]) => ({
  type: 'paragraph',
  content: [{ type: 'text', text, ...(marks && { marks }) }],
});
const linkTo = (href: string) => doc(says('here', [{ type: 'link', attrs: { href } }]));
const video = (url: string) => doc({ type: 'video', attrs: { url } });
const PICTURE = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const picture = (more = {}) => ({ type: 'image', attrs: { pictureId: PICTURE, alt: '', ...more } });

function nested(depth: number): PageList {
  const inside = depth > 1 ? [nested(depth - 1)] : [];
  return {
    type: 'bulletList',
    content: [{ type: 'listItem', content: [{ type: 'paragraph' }, ...inside] }],
  };
}
const button = (more = {}) => ({
  type: 'button',
  attrs: { label: 'Practice', url: 'https://example.org/practice', ...more },
});
const embed = (more = {}) => ({
  type: 'embed',
  attrs: { url: 'https://example.org/chart', title: 'Calls by month', ...more },
});
const cells = (count: number) =>
  Array.from({ length: count }, () => ({ type: 'tableCell', content: [says('x')] }));
const table = (rows: number, columns: number) => ({
  type: 'table',
  content: Array.from({ length: rows }, () => ({ type: 'tableRow', content: cells(columns) })),
});
const uneven = {
  type: 'table',
  content: [1, 2].map((count) => ({ type: 'tableRow', content: cells(count) })),
};
const fold = (content: unknown[], title: unknown[] = [{ type: 'text', text: 'If they wait' }]) => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: title },
    { type: 'detailsContent', content },
  ],
});
const HTTPS = 'https://example.org/talk.mp4';
const takes = (value: unknown): boolean => PageDocInput.safeParse(value).success;

const HARMFUL = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  '\u0001javascript:alert(1)',
  'java\nscript:alert(1)',
  'javascript://example.org/%0aalert(1)',
  'data:text/html,<script>alert(1)</script>',
  'blob:https://example.org/1',
  'vbscript:x',
  'file:///etc/passwd',
  '//example.org',
  '/admin',
  '',
];

describe('how words look', () => {
  const looks = (...marks: unknown[]) => takes(doc(says('words', marks)));

  it('takes every mark, and all of them at once', () => {
    const plain = ['bold', 'italic', 'underline', 'strike', 'code', 'subscript', 'superscript'];
    expect(
      looks(
        ...plain.map((type) => ({ type })),
        { type: 'link', attrs: { href: HTTPS } },
        { type: 'color', attrs: { color: 'main' } },
        { type: 'highlight', attrs: { color: '#FFEE00' } },
        { type: 'size', attrs: { size: 'huge' } },
        { type: 'font', attrs: { name: 'serif' } },
      ),
    ).toBe(true);
  });

  it.each([
    ['a color by another name', { type: 'color', attrs: { color: 'red' } }],
    ['more than a color', { type: 'color', attrs: { color: '#FF0000;position:fixed' } }],
    ['code of a style sheet', { type: 'highlight', attrs: { color: 'url(https://x.org)' } }],
    ['a color with a style', { type: 'color', attrs: { color: 'main', style: 'top:0' } }],
    ['no color', { type: 'color' }],
    ['a size in pixels', { type: 'size', attrs: { size: '90px' } }],
    ['an unknown font family', { type: 'font', attrs: { name: 'Comic' } }],
    ['something on a plain mark', { type: 'strike', attrs: { onclick: 'x' } }],
  ])('refuses %s', (_, mark) => {
    expect(looks(mark)).toBe(false);
  });
});

it('takes a picture beside the words, on a side it knows', () => {
  expect(takes(doc(picture({ size: 'small', side: 'end' })))).toBe(true);
  expect(takes(doc(picture({ size: 'small', side: 'left' })))).toBe(false);
  expect(takes(doc(picture({ side: 'start' })))).toBe(false);
  expect(takes(doc(picture({ size: 'full', side: 'end' })))).toBe(false);
});

it('takes an equation as its author typed it, and nothing more with it', () => {
  const math = (attrs: unknown) =>
    takes(doc({ type: 'paragraph', content: [{ type: 'math', attrs }] }));
  expect(math({ tex: 'E = mc^2' })).toBe(true);
  expect(math({ tex: ' ' })).toBe(false);
  expect(math({ tex: 'x'.repeat(1001) })).toBe(false);
  expect(math({ tex: 'x', html: '<b>' })).toBe(false);
});

it('takes a list of contents that says nothing itself', () => {
  expect(takes(doc({ type: 'contents' }))).toBe(true);
  expect(takes(doc({ type: 'contents', attrs: { html: '<b>' } }))).toBe(false);
});

it('takes a footnote that is text alone', () => {
  const footnote = (attrs: unknown) =>
    takes(doc({ type: 'paragraph', content: [{ type: 'footnote', attrs }] }));
  expect(footnote({ text: 'See the price list.' })).toBe(true);
  expect(footnote({ text: '' })).toBe(false);
  expect(footnote({ text: 'x', url: HTTPS })).toBe(false);
});

describe('how lines stand', () => {
  const line = (attrs: unknown) => takes(doc({ type: 'paragraph', attrs }));
  const checks = (attrs: unknown) =>
    takes(doc({ type: 'taskList', content: [{ type: 'taskItem', attrs, content: [says('x')] }] }));

  it('takes a side, an indent and a spacing, for a heading too', () => {
    expect(line({ align: 'center', indent: 4, spacing: 'wide' })).toBe(true);
    expect(line({})).toBe(true);
    expect(takes(doc({ type: 'heading', attrs: { level: 2, align: 'end' } }))).toBe(true);
  });

  it.each([{ align: 'left' }, { indent: 5 }, { indent: 0 }, { spacing: '9' }, { style: 'top:0' }])(
    'refuses %j',
    (attrs) => expect(line(attrs)).toBe(false),
  );

  it('takes a check list whose items say whether they are done, and nothing more', () => {
    expect(checks({ checked: true })).toBe(true);
    expect(checks({})).toBe(false);
    expect(checks({ checked: 'yes' })).toBe(false);
    expect(checks({ checked: false, name: 'x' })).toBe(false);
  });
});

describe('merged cells, widths and colors in a table', () => {
  const cell = (attrs?: object) => ({
    type: 'tableCell',
    ...(attrs && { attrs }),
    content: [says('x')],
  });
  const rows = (...lines: object[][]) =>
    takes(doc({ type: 'table', content: lines.map((content) => ({ type: 'tableRow', content })) }));

  it('takes a table that its cells fill, a row of nothing but merged ones too', () => {
    expect(rows([cell({ colspan: 2 }), cell()], [cell(), cell(), cell()])).toBe(true);
    expect(rows([cell({ rowspan: 2 }), cell()], [cell()])).toBe(true);
    expect(rows([cell({ colspan: 2, rowspan: 2 })], [])).toBe(true);
    expect(rows([cell({ colwidth: [120], color: 'main' }), cell({ color: '#FFEE00' })])).toBe(true);
  });

  it.each<[string, object[][]]>([
    ['a hole', [[cell({ colspan: 2 })], [cell()]]],
    ['a cell out of the side', [[cell()], [cell({ colspan: 2 })]]],
    ['a cell out of the end', [[cell({ rowspan: 3 })], []]],
    ['two cells in one place', [[cell(), cell({ rowspan: 2 })], [cell({ colspan: 2 })]]],
    ['more columns than there can be', [[cell({ colspan: 12 }), cell()]]],
    ['a width too many', [[cell({ colwidth: [100, 100] })]]],
    ['a width that is no number', [[cell({ colwidth: ['1px;x'] })]]],
    ['a color by another name', [[cell({ color: 'red' })]]],
    ['a style', [[cell({ style: 'top:0' })]]],
    ['nothing', [[]]],
  ])('refuses %s', (_, lines) => {
    expect(rows(...lines)).toBe(false);
  });
});

describe('a page as its author sends it', () => {
  it('takes every part a page can have', () => {
    const page = doc(
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'One' }] },
      says('words', [{ type: 'bold' }, { type: 'italic' }, { type: 'underline' }]),
      { type: 'paragraph', content: [{ type: 'hardBreak' }] },
      { type: 'blockquote', content: [says('said')] },
      { type: 'horizontalRule' },
      nested(MAX_LIST_DEPTH),
      picture({ alt: 'A desk' }),
      picture({ decorative: true }),
      { type: 'video', attrs: { url: 'https://example.org/talk.mp4' } },
      picture({ size: 'small', caption: 'By hand' }),
      button(),
      { type: 'note', content: [says('Listen'), nested(MAX_LIST_DEPTH)] },
      table(3, 2),
      fold([says('Wait')]),
      { type: 'package' },
      embed(),
      ...EMBED_HEIGHTS.map((height) => embed({ height })),
    );
    expect(PageDocInput.parse(page)).toEqual(page);
  });

  it.each([
    ['a script', doc({ type: 'script', content: [{ type: 'text', text: 'alert(1)' }] })],
    ['HTML', doc({ type: 'html', html: '<b>x</b>' })],
    ['plain HTML in place of a page', '<p>words</p>'],
    ['an attribute of its own', doc({ ...says('x'), attrs: { onclick: 'alert(1)' } })],
    ['a mark it does not know', doc(says('x', [{ type: 'style' }]))],
    [
      'an attribute on a link',
      doc(says('x', [{ type: 'link', attrs: { href: 'https://example.org/', onclick: 'x' } }])),
    ],
    ['an attribute on a video', doc({ type: 'video', attrs: { url: HTTPS, srcdoc: '<b>' } })],
    ['an attribute on a picture', doc(picture({ onerror: 'alert(1)' }))],
    ['a decorative flag made of text', doc(picture({ decorative: 'false' }))],
    ['a picture whose id is not one', doc(picture({ pictureId: '../../me' }))],
    ['a heading of the level of the title', doc({ type: 'heading', attrs: { level: 1 } })],
    [
      'a picture by its address',
      doc({ type: 'image', attrs: { src: 'https://example.org/a.png' } }),
    ],
    ['a list that goes too deep', doc(nested(MAX_LIST_DEPTH + 1))],
    [
      'a video in a line of text',
      doc({ type: 'paragraph', content: [video('https://e.org/').content[0]] }),
    ],
    ['a NUL', doc(says('a\u0000b'))],
    ['half a character', doc(says('a\ud800b'))],
    ['more than fits', doc(says('a'.repeat(MAX_PAGE_LENGTH)))],
    ['a size of its own', doc(picture({ size: '900px' }))],
    ['no words as the caption', doc(picture({ caption: '' }))],
    ['a caption that is too long', doc(picture({ caption: 'a'.repeat(301) }))],
    ['an embed without a name', doc(embed({ title: ' ' }))],
    ['an embed with a name that is too long', doc(embed({ title: 'a'.repeat(201) }))],
    ['an embed of a height of its own', doc(embed({ height: '9000px' }))],
    ['an embed that asks for the microphone', doc(embed({ allow: 'microphone' }))],
    ['an embed that lifts its limits', doc(embed({ sandbox: '' }))],
    ['an embed with HTML of its own', doc(embed({ srcdoc: '<script>alert(1)</script>' }))],
    ['an embed code in place of an address', doc(embed({ url: '<iframe src="https://e.org/">' }))],
    ['an embed that is not on https', doc(embed({ url: 'http://example.org/' }))],
    ['too many embeds', doc(...Array.from({ length: MAX_PAGE_EMBEDS + 1 }, () => embed()))],
    ['an embed in a note', doc({ type: 'note', content: [embed()] })],
    ['an embed in a fold-out', doc(fold([embed()]))],
    ['a button that says nothing', doc(button({ label: ' ' }))],
    ['a button that says too much', doc(button({ label: 'a'.repeat(81) }))],
    ['an attribute on a button', doc(button({ onclick: 'alert(1)' }))],
    ['a note with nothing in it', doc({ type: 'note', content: [] })],
    ['a note in a note', doc({ type: 'note', content: [{ type: 'note', content: [says('x')] }] })],
    ['a picture in a note', doc({ type: 'note', content: [picture()] })],
    ['a table with too many rows', doc(table(MAX_TABLE_ROWS + 1, 1))],
    ['a table with too many columns', doc(table(1, MAX_TABLE_COLUMNS + 1))],
    ['a table with a cell missing', doc(uneven)],
    ['a table with no rows', doc({ type: 'table', content: [] })],
    ['a fold-out in a fold-out', doc(fold([fold([says('x')])]))],
    ['a table in a fold-out', doc(fold([table(1, 1)]))],
    ['a fold-out that is only a title', doc(fold([]))],
    ['a link in the title of a fold-out', doc(fold([says('x')], says('x', []).content))],
    ['two packages', doc({ type: 'package' }, { type: 'package' })],
    ['a package it names itself', doc({ type: 'package', attrs: { url: HTTPS } })],
    ['a package in a note', doc({ type: 'note', content: [{ type: 'package' }] })],
    ['too many pictures', doc(...Array.from({ length: 51 }, () => picture()))],
  ])('refuses %s', (_name, page) => {
    expect(takes(page)).toBe(false);
  });

  it.each([...HARMFUL, 'https://name:word@example.org/'])(
    'refuses %j as a link, on a button, as a video and in a frame',
    (address) => {
      expect(takes(doc(button({ url: address })))).toBe(false);
      expect(takes(linkTo(address))).toBe(false);
      expect(takes(video(address))).toBe(false);
      expect(takes(doc(embed({ url: address })))).toBe(false);
    },
  );

  it('takes a video over https only', () => {
    expect(takes(video('http://example.org/talk.mp4'))).toBe(false);
    expect(takes(linkTo('http://example.org/'))).toBe(true);
  });

  it('names each picture once', () => {
    const page = PageDocInput.parse(doc(picture(), picture({ pictureId: PICTURE.toUpperCase() })));
    expect(pagePictures(page)).toEqual([PICTURE]);
  });
});

describe('a page as it is sent on', () => {
  const reads = (value: unknown): boolean => PageDoc.safeParse(value).success;

  it('reads what was kept, whatever a new address must be', () => {
    expect(reads(linkTo('http://example.org/'))).toBe(true);
    expect(reads(video(HTTPS))).toBe(true);
  });

  it.each(HARMFUL)('stops at %j, however it got into the database', (address) => {
    expect(reads(linkTo(address))).toBe(false);
    expect(reads(doc(button({ url: address })))).toBe(false);
    expect(reads(video(address))).toBe(false);
    expect(reads(doc(embed({ url: address })))).toBe(false);
  });

  it.each([
    ['a part it does not know', doc({ type: 'script' })],
    ['an attribute it does not know', doc({ ...says('x'), attrs: { onclick: 'alert(1)' } })],
    ['HTML', '<p>words</p>'],
    ['an embed that asks for the camera', doc(embed({ allow: 'camera' }))],
    ['an embed that is not on https', doc(embed({ url: 'http://example.org/' }))],
  ])('stops at %s', (_name, page) => {
    expect(reads(page)).toBe(false);
  });
});
