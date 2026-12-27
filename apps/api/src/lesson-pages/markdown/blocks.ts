import { MAX_LIST_DEPTH, PAGE_HEADING_LEVELS } from '@open-lms/contracts';
import { addressOf, escapeText, isWebAddress } from './escape.js';
import { inlineMarkdown } from './inline.js';
import { noteFor, notesOnOthers, type PageNode, toNode } from './nodes.js';

/** Where a block stands: how many lists it is in, and whether a list needs the other mark. */
interface Place {
  depth: number;
  other: boolean;
}

/** Undefined for what cannot be written, such as a video without an address. */
type Write = (node: PageNode, place: Place) => string | undefined;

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

const quote: Write = ({ content }, { depth }) =>
  indented(
    written(content, depth)
      .map(({ markdown }) => markdown)
      .join('\n\n'),
    '> ',
    '> ',
  );

/** A list right under a paragraph stays close to it. Everything else is an empty line apart. */
function listItem(value: unknown, depth: number): string {
  const parts = written(toNode(value).content, depth);
  return parts.reduce((all, { type, markdown }, at) => {
    const close = LISTS.has(type) && at > 0 && !LISTS.has(parts[at - 1].type);
    return at === 0 ? markdown : all + (close ? '\n' : '\n\n') + markdown;
  }, '');
}

type Marker = (at: number) => string;

const list =
  (marker: Marker, otherMarker: Marker, checks = false): Write =>
  ({ content }, { depth, other }) => {
    const items = content.map((item, at) => {
      const bullet = (other ? otherMarker : marker)(at);
      const mark = checks
        ? bullet + (toNode(item).attrs.checked === true ? '[x] ' : '[ ] ')
        : bullet;
      return { item, mark, under: ' '.repeat(bullet.length) };
    });
    return depth >= MAX_LIST_DEPTH
      ? undefined
      : items
          .map(({ item, mark, under }) => indented(listItem(item, depth + 1), mark, under))
          .join('\n');
  };

const picture: Write = ({ attrs: { pictureId, alt } }) =>
  typeof pictureId === 'string' && PICTURE_ID.test(pictureId)
    ? `![${escapeText(typeof alt === 'string' ? alt : '')}](picture:${pictureId})`
    : undefined;

const video: Write = ({ attrs: { url } }) =>
  isWebAddress(url) ? `@[video](${addressOf(url)})` : undefined;

/** Not said in the Markdown: `from-markdown/looks.ts` keeps them when a line is written anew. */
export const LINE_ATTRS = ['align', 'spacing', 'indent'];
const bullets = (checks = false) =>
  list(
    () => '- ',
    () => '* ',
    checks,
  );
/** How each kind of block is written. `__tests__/forms.ts` shows every form with its page part. */
const KINDS = new Map<string, Kind>([
  ['paragraph', { write: paragraph, attrs: LINE_ATTRS }],
  ['heading', { write: heading, attrs: ['level', ...LINE_ATTRS] }],
  ['bulletList', { write: bullets() }],
  ['taskList', { write: bullets(true) }],
  [
    'orderedList',
    {
      write: list(
        (at) => `${at + 1}. `,
        (at) => `${at + 1}) `,
      ),
    },
  ],
  ['blockquote', { write: quote }],
  ['horizontalRule', { write: () => '---' }],
  ['image', { write: picture, attrs: ['pictureId', 'alt'] }],
  ['video', { write: video, attrs: ['url'] }],
]);
const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);

function blockMarkdown(node: PageNode, place: Place): string {
  const kind = KINDS.get(node.type);
  const markdown = kind?.write(node, place);
  return markdown === undefined
    ? noteFor(node.type)
    : markdown + notesOnOthers(node, kind?.attrs ?? []);
}

/**
 * Blocks side by side. Two lists of one kind in a row would be read as one, so they take turns
 * with their mark.
 */
function written(content: readonly unknown[], depth: number) {
  let before = { type: '', other: false };
  return content.map(toNode).map((node) => {
    const other = LISTS.has(node.type) && node.type === before.type && !before.other;
    before = { type: node.type, other };
    return { type: node.type, markdown: blockMarkdown(node, { depth, other }) };
  });
}

/** Each block of a page as Markdown, in order. Pure, and it never throws on what is kept. */
export const pageBlocks = (doc: unknown): string[] =>
  written(toNode(doc).content, 0).map(({ markdown }) => markdown);
