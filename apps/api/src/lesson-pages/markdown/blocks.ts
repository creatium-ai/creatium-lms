import { MAX_LIST_DEPTH, PAGE_HEADING_LEVELS } from '@open-lms/contracts';
import { addressOf, escapeText, isWebAddress } from './escape.js';
import { inlineMarkdown } from './inline.js';
import { noteFor, notesOnOthers, type PageNode, toNode } from './nodes.js';

/** Undefined for what cannot be written, such as a video without an address. */
type Write = (node: PageNode, depth: number) => string | undefined;

interface Kind {
  write: Write;
  /** What can be set on it. Anything else gets a note. */
  attrs?: readonly string[];
}

const EMPTY_LINE = '[empty line]';
const PICTURE_ID = /^[0-9a-f-]{36}$/i;

const after = (start: string, line: string): string =>
  line === '' ? start.trimEnd() : start + line;

function indented(markdown: string, first: string, rest: string): string {
  const [head, ...more] = markdown.split('\n');
  return [first + head, ...more.map((line) => after(rest, line))].join('\n');
}

const paragraph: Write = ({ content }) => inlineMarkdown(content) || EMPTY_LINE;

const heading: Write = ({ attrs, content }) => {
  const level = PAGE_HEADING_LEVELS.find((one) => one === attrs.level);
  // Signs at the end of a heading would be read as its end, not as words.
  const words = inlineMarkdown(content).replace(/(^|\s)(#+)$/, '$1\\$2');
  return level && `${'#'.repeat(level)} ${words}`.trimEnd();
};

const quote: Write = ({ content }, depth) =>
  indented(content.map((one) => blockMarkdown(one, depth)).join('\n\n'), '> ', '> ');

/** A list right under a paragraph stays close to it. Everything else is an empty line apart. */
function listItem(value: unknown, depth: number): string {
  const parts = toNode(value).content.map((one) => ({
    list: LISTS.has(toNode(one).type),
    markdown: blockMarkdown(one, depth),
  }));
  return parts.reduce((all, { list, markdown }, at) => {
    const close = list && at > 0 && !parts[at - 1].list;
    return at === 0 ? markdown : all + (close ? '\n' : '\n\n') + markdown;
  }, '');
}

const list =
  (markerAt: (at: number) => string): Write =>
  ({ content }, depth) =>
    depth >= MAX_LIST_DEPTH
      ? undefined
      : content
          .map((item, at) => {
            const marker = markerAt(at);
            return indented(listItem(item, depth + 1), marker, ' '.repeat(marker.length));
          })
          .join('\n');

const picture: Write = ({ attrs: { pictureId, alt } }) =>
  typeof pictureId === 'string' && PICTURE_ID.test(pictureId)
    ? `![${escapeText(typeof alt === 'string' ? alt : '')}](picture:${pictureId})`
    : undefined;

const video: Write = ({ attrs: { url } }) =>
  isWebAddress(url) ? `@[video](${addressOf(url)})` : undefined;

/** How each kind of block is written. `__tests__/forms.ts` shows every form with its page part. */
const KINDS = new Map<string, Kind>([
  ['paragraph', { write: paragraph }],
  ['heading', { write: heading, attrs: ['level'] }],
  ['bulletList', { write: list(() => '- ') }],
  ['orderedList', { write: list((at) => `${at + 1}. `) }],
  ['blockquote', { write: quote }],
  ['horizontalRule', { write: () => '---' }],
  ['image', { write: picture, attrs: ['pictureId', 'alt'] }],
  ['video', { write: video, attrs: ['url'] }],
]);
const LISTS = new Set(['bulletList', 'orderedList']);

function blockMarkdown(value: unknown, depth: number): string {
  const node = toNode(value);
  const kind = KINDS.get(node.type);
  const markdown = kind?.write(node, depth);
  return markdown === undefined
    ? noteFor(node.type)
    : markdown + notesOnOthers(node, kind?.attrs ?? []);
}

/** Each block of a page as Markdown, in order. Pure, and it never throws on what is kept. */
export const pageBlocks = (doc: unknown): string[] =>
  toNode(doc).content.map((block) => blockMarkdown(block, 0));
