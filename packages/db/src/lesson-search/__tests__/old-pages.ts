/** Pages as they are stored: every block there is or will be, and some that are broken. */

const text = (words: string) => ({ type: 'text', text: words });
export const line = (words: string) => ({ type: 'paragraph', content: [text(words)] });
const cell = (type: string, words: string) => ({ type, content: [line(words)] });
const page = (...content: unknown[]) => ({ type: 'doc', content });
const address = 'https://addresses.example.test/hidden';

export const EVERY_BLOCK = page(
  line('paragraphword'),
  { type: 'paragraph', content: [{ type: 'footnote', attrs: { text: 'footnoteword' } }] },
  { type: 'heading', attrs: { level: 2 }, content: [text('headingword')] },
  { type: 'blockquote', content: [line('quoteword')] },
  { type: 'horizontalRule' },
  {
    type: 'bulletList',
    content: [
      {
        type: 'listItem',
        content: [
          line('listword'),
          { type: 'orderedList', content: [{ type: 'listItem', content: [line('deepword')] }] },
        ],
      },
    ],
  },
  {
    type: 'taskList',
    content: [{ type: 'taskItem', attrs: { checked: true }, content: [line('checkword')] }],
  },
  { type: 'image', attrs: { pictureId: 'pictureid', alt: 'altword', caption: 'captionword' } },
  { type: 'video', attrs: { url: address } },
  { type: 'button', attrs: { label: 'buttonword', url: address } },
  { type: 'embed', attrs: { url: address, title: 'embedword', height: 'tall' } },
  { type: 'package' },
  { type: 'note', content: [line('noteword')] },
  {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: [cell('tableHeader', 'headerword'), cell('tableCell', 'cellword')],
      },
    ],
  },
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [text('foldword')] },
      { type: 'detailsContent', content: [line('insideword')] },
    ],
  },
);

export const EVERY_WORD = [
  'paragraphword',
  'footnoteword',
  'headingword',
  'quoteword',
  'listword',
  'deepword',
  'checkword',
  'altword',
  'captionword',
  'buttonword',
  'embedword',
  'noteword',
  'headerword',
  'cellword',
  'foldword',
  'insideword',
];
/** Each has one good line, which is found whatever stands around it. */
export const BROKEN: readonly unknown[] = [
  page(
    { type: 'paragraph', content: [{ type: 'footnote', attrs: { text: 42 } }] },
    line('goodword'),
  ),
  page({ type: 'hologram', content: [line('unknownword')] }, line('goodword')),
  page(null, 7, 'x', [], [line('nestedword')], {}, { type: 5 }, line('goodword')),
  page(
    { type: 'paragraph' },
    { type: 'paragraph', content: 'x' },
    { type: 'paragraph', content: [{ type: 'text' }, { type: 'text', text: 9 }, null] },
    line('goodword'),
  ),
  page(
    { type: 'image' },
    { type: 'image', attrs: null },
    { type: 'button', attrs: ['x'] },
    { type: 'embed', attrs: { title: { a: 1 } } },
    line('goodword'),
  ),
];
/** Nothing of these can be read. */
export const WORDLESS: readonly unknown[] = [
  {},
  { type: 'doc' },
  { type: 'doc', content: null },
  { type: 'doc', content: 'x' },
  { type: 'doc', content: { type: 'paragraph' } },
];
