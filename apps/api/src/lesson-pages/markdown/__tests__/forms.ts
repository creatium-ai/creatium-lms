import {
  type PageBlock,
  type PageCheckItem,
  type PageInline,
  type PageList,
  type PageListItem,
  type PageMark,
} from '@open-lms/contracts';

export const text = (value: string, ...marks: PageMark['type'][]): PageInline => ({
  type: 'text',
  text: value,
  ...(marks.length > 0 && { marks: marks.map((type) => ({ type }) as PageMark) }),
});
export const link = (value: string, href: string): PageInline => ({
  type: 'text',
  text: value,
  marks: [{ type: 'link', attrs: { href } }],
});
export const br: PageInline = { type: 'hardBreak' };
export const p = (...content: PageInline[]) => ({ type: 'paragraph' as const, content });
export const li = (...content: PageListItem['content']): PageListItem => ({
  type: 'listItem',
  content,
});
/** An item of a checklist, ticked or not. */
export const check = (checked: boolean, ...content: PageCheckItem['content']): PageCheckItem => ({
  type: 'taskItem',
  attrs: { checked },
  content,
});
export const tasks = (...content: PageCheckItem[]): PageList => ({ type: 'taskList', content });
const list =
  (type: 'bulletList' | 'orderedList') =>
  (...content: PageListItem[]): PageList => ({ type, content });
export const ul = list('bulletList');
export const ol = list('orderedList');
const heading = (level: 2 | 3, ...content: PageInline[]) => ({
  type: 'heading' as const,
  attrs: { level },
  content,
});
const PICTURE = 'a3f1c2d4-0000-4000-8000-000000000001';

interface Form {
  name: string;
  block: PageBlock;
  markdown: string;
}

/**
 * Every form a page is written in as Markdown, one row each. This is the one list of them: what
 * reads the Markdown back has to take each `markdown` here to its `block`.
 */
export const FORMS: Form[] = [
  { name: 'a paragraph', block: p(text('Plain words')), markdown: 'Plain words' },
  { name: 'an empty paragraph', block: { type: 'paragraph' }, markdown: '[empty line]' },
  { name: 'a heading', block: heading(2, text('First')), markdown: '## First' },
  { name: 'a heading under it', block: heading(3, text('Then')), markdown: '### Then' },
  { name: 'an empty heading', block: { ...heading(2), content: [] }, markdown: '##' },
  { name: 'a paragraph that is only a line break', block: p(br), markdown: '\\' },
  { name: 'a heading that is only a line break', block: heading(2, br), markdown: '## \\' },
  { name: 'bold', block: p(text('a '), text('b', 'bold'), text(' c')), markdown: 'a **b** c' },
  { name: 'italic', block: p(text('b', 'italic')), markdown: '*b*' },
  { name: 'underline', block: p(text('b', 'underline')), markdown: '++b++' },
  {
    name: 'all three together',
    block: p(text('b', 'bold', 'italic', 'underline')),
    markdown: '++***b***++',
  },
  {
    name: 'marks that change within a word',
    block: p(text('a', 'bold'), text('b', 'italic'), text('c', 'bold', 'italic')),
    markdown: '**a***b**c***',
  },
  {
    name: 'a link',
    block: p(link('the plan', 'https://example.org/a')),
    markdown: '[the plan](https://example.org/a)',
  },
  {
    name: 'a link to an address with brackets',
    block: p(link('x', 'https://example.org/a_(b)')),
    markdown: '[x](<https://example.org/a_(b)>)',
  },
  {
    name: 'a link that is partly bold',
    block: p(link('see ', 'https://example.org/'), {
      type: 'text',
      text: 'this',
      marks: [{ type: 'bold' }, { type: 'link', attrs: { href: 'https://example.org/' } }],
    }),
    markdown: '[see **this**](https://example.org/)',
  },
  { name: 'a hard break', block: p(text('one'), br, text('two')), markdown: 'one\\\ntwo' },
  {
    name: 'two hard breaks, and one at the end',
    block: p(text('one'), br, br, text('two'), br),
    markdown: 'one\\\n\\\ntwo\\',
  },
  {
    name: 'a hard break in a heading',
    block: heading(2, text('one'), br, text('two')),
    markdown: '## one\\\ntwo',
  },
  { name: 'a list', block: ul(li(p(text('a'))), li(p(text('b')))), markdown: '- a\n- b' },
  {
    name: 'a numbered list',
    block: ol(li(p(text('a'))), li(p(text('b')))),
    markdown: '1. a\n2. b',
  },
  {
    name: 'a list in a list, up to five deep',
    block: ul(
      li(
        p(text('1')),
        ol(li(p(text('2')), ul(li(p(text('3')), ul(li(p(text('4')), ul(li(p(text('5')))))))))),
      ),
    ),
    markdown: '- 1\n  1. 2\n     - 3\n       - 4\n         - 5',
  },
  {
    name: 'a checklist',
    block: tasks(check(true, p(text('a'))), check(false, p(text('b')))),
    markdown: '- [x] a\n- [ ] b',
  },
  {
    name: 'a checklist in a checklist, with more under an item',
    block: tasks(
      check(true, p(text('a')), tasks(check(false, p(text('b'))))),
      check(false, p(text('c')), p(text('d')), ol(li(p(text('e'))))),
    ),
    markdown: '- [x] a\n  - [ ] b\n- [ ] c\n\n  d\n  1. e',
  },
  {
    name: 'a checklist without words, and one that starts with a list',
    block: tasks(check(true, { type: 'paragraph' }), check(false, ul(li(p(text('a')))))),
    markdown: '- [x] [empty line]\n- [ ] - a',
  },
  {
    name: 'two paragraphs in one list item',
    block: ul(li(p(text('a')), p(text('b'))), li(p(text('c')))),
    markdown: '- a\n\n  b\n- c',
  },
  {
    name: 'two lists side by side, the second with the other mark',
    block: ul(li(p(text('a')), ul(li(p(text('b')))), ul(li(p(text('c')))), ul(li(p(text('d')))))),
    markdown: '- a\n  - b\n\n  * c\n\n  - d',
  },
  {
    name: 'two numbered lists side by side, the second with the other mark',
    block: ul(li(p(text('a')), ol(li(p(text('b')))), ol(li(p(text('c'))), li(p(text('d')))))),
    markdown: '- a\n  1. b\n\n  1) c\n  2) d',
  },
  {
    name: 'a quote',
    block: { type: 'blockquote', content: [p(text('a')), p(text('b'), br, text('c'))] },
    markdown: '> a\n>\n> b\\\n> c',
  },
  { name: 'a line', block: { type: 'horizontalRule' }, markdown: '---' },
  {
    name: 'a picture, by its id',
    block: { type: 'image', attrs: { pictureId: PICTURE, alt: 'A [red] door' } },
    markdown: `![A \\[red\\] door](picture:${PICTURE})`,
  },
  {
    name: 'a picture without a description',
    block: { type: 'image', attrs: { pictureId: PICTURE, alt: '' } },
    markdown: `![](picture:${PICTURE})`,
  },
  {
    name: 'a video',
    block: { type: 'video', attrs: { url: 'https://example.org/watch?v=1' } },
    markdown: '@[video](https://example.org/watch?v=1)',
  },
];

/** Blocks whose form depends on the one before. The rows above show the same within a list. */
export const SIDE_BY_SIDE: { name: string; blocks: PageBlock[]; markdown: string }[] = [
  {
    name: 'lists of the same kind take turns with their mark',
    blocks: [ul(li(p(text('a')))), ul(li(p(text('b')))), ul(li(p(text('c'))))],
    markdown: '- a\n\n* b\n\n- c',
  },
  {
    name: 'numbered lists take turns with theirs',
    blocks: [ol(li(p(text('a')))), ol(li(p(text('b')))), ol(li(p(text('c'))))],
    markdown: '1. a\n\n1) b\n\n1. c',
  },
  {
    name: 'a list after one of the other kind, or after a paragraph, starts with the first mark',
    blocks: [
      ul(li(p(text('a')))),
      ol(li(p(text('b')))),
      ul(li(p(text('c')))),
      p(text('d')),
      ul(li(p(text('e')))),
    ],
    markdown: '- a\n\n1. b\n\n- c\n\nd\n\n- e',
  },
  {
    name: 'a list and a checklist keep apart by their boxes, two checklists by their mark',
    blocks: [
      ul(li(p(text('a')))),
      tasks(check(true, p(text('b')))),
      tasks(check(false, p(text('c')))),
      ul(li(p(text('d')))),
    ],
    markdown: '- a\n\n- [x] b\n\n* [ ] c\n\n- d',
  },
];

/** Text that looks like Markdown, and how it is written so it stays text. */
export const ESCAPED: [string, string][] = [
  ['5 * 3 * 2', '5 \\* 3 \\* 2'],
  ['snake_case_name', 'snake\\_case\\_name'],
  ['[a](b)', '\\[a\\](b)'],
  ['`code`', '\\`code\\`'],
  ['C:\\temp', 'C:\\\\temp'],
  ['C++', 'C\\+\\+'],
  ['~~gone~~', '\\~\\~gone\\~\\~'],
  ['<b>bold</b>', '\\<b>bold\\</b>'],
  ['&copy; and R&D', '\\&copy; and R&D'],
  ['# not a heading', '\\# not a heading'],
  ['> not a quote', '\\> not a quote'],
  ['- not a list', '\\- not a list'],
  ['[x] no box', '\\[x\\] no box'],
  ['1. not a list', '1\\. not a list'],
  ['12) not a list', '12\\) not a list'],
  ['---', '\\---'],
  ['===', '\\==='],
  ['Item #4 costs 1.5 - or 2', 'Item #4 costs 1.5 - or 2'],
];
