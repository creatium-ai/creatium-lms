import {
  MAX_EQUATION_LENGTH,
  MAX_FOOTNOTE_LENGTH,
  type PageBlock,
  type PageDoc,
  type PageInline,
  type PageParagraph,
} from '@open-lms/contracts';
import { isList, listOf } from './clean-list';
import { lookOf } from './line-look';
import { markOf } from './clean-mark';
import { mediaOf, textOf, UNKEPT } from './clean-media';
import { tableOf } from './clean-table';

/** A part of what the editor holds. It adds things of its own, which are not kept. */
export interface EditorNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: EditorNode[];
}

function textPart({ text: typed, marks: worn = [] }: EditorNode): PageInline[] {
  const text = typed?.replace(UNKEPT, '');
  if (!text) {
    return [];
  }
  const marks = worn.flatMap(markOf);
  return [{ type: 'text', text, ...(marks.length > 0 ? { marks } : {}) }];
}

function footnoteOf({ attrs }: EditorNode): PageInline[] {
  const text = textOf(attrs?.text, MAX_FOOTNOTE_LENGTH).trim();
  return text ? [{ type: 'footnote', attrs: { text } }] : [];
}

function equationOf({ attrs }: EditorNode): PageInline[] {
  const tex = textOf(attrs?.tex, MAX_EQUATION_LENGTH).trim();
  return tex ? [{ type: 'math', attrs: { tex } }] : [];
}

function inlineOf(node: EditorNode): PageInline[] {
  switch (node.type) {
    case 'text':
      return textPart(node);
    case 'hardBreak':
      return [{ type: 'hardBreak' }];
    case 'footnote':
      return footnoteOf(node);
    case 'math':
      return equationOf(node);
    default:
      return [];
  }
}

const wordsOf = ({ content = [] }: EditorNode): { content?: PageInline[] } => {
  const words = content.flatMap(inlineOf);
  return words.length > 0 ? { content: words } : {};
};

/** Where a line stands, left out when it says nothing. */
function paragraphOf(node: EditorNode): PageParagraph {
  const attrs = lookOf(node.attrs);
  const isPlain = Object.keys(attrs).length === 0;
  return { type: 'paragraph', ...(isPlain ? {} : { attrs }), ...wordsOf(node) };
}

const headingOf = (node: EditorNode): PageBlock => ({
  type: 'heading',
  attrs: { level: node.attrs?.level === 3 ? 3 : 2, ...lookOf(node.attrs) },
  ...wordsOf(node),
});

/** The lines and lists in a part that holds only those. */
const partsOf = (content: EditorNode[]) =>
  content.map((part) => (isList(part) ? listOf(part, paragraphOf) : paragraphOf(part)));

const EMPTY_LINE: PageParagraph = { type: 'paragraph' };

/** A title with no look of its own, and what opens under it. */
function foldOf({ content = [] }: EditorNode): PageBlock {
  const [title, body] = content;
  const text = (title?.content ?? []).map((part) => textOf(part.text, Infinity)).join('');
  const parts = partsOf(body?.content ?? []);
  return {
    type: 'details',
    content: [
      { type: 'detailsSummary', ...(text ? { content: [{ type: 'text', text }] } : {}) },
      { type: 'detailsContent', content: parts.length > 0 ? parts : [EMPTY_LINE] },
    ],
  };
}

/** A list, a quote or a note. One with nothing in it is left out. */
function groupOf(node: EditorNode): PageBlock[] {
  const { type, content } = node;
  if (!content?.length) {
    return [];
  }
  if (type === 'note') {
    return [{ type, content: partsOf(content) }];
  }
  return isList(node)
    ? [listOf(node, paragraphOf)]
    : [{ type: 'blockquote', content: content.map(paragraphOf) }];
}

function blockOf(node: EditorNode): PageBlock[] {
  switch (node.type) {
    case 'paragraph':
      return [paragraphOf(node)];
    case 'heading':
      return [headingOf(node)];
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
    case 'blockquote':
    case 'note':
      return groupOf(node);
    case 'table':
      return tableOf(node, paragraphOf);
    case 'details':
      return [foldOf(node)];
    default:
      return mediaOf(node);
  }
}

const isEmptyLine = (block: PageBlock | undefined): boolean =>
  block?.type === 'paragraph' && !block.content;

/** What the editor holds, as the API takes it. The empty lines it keeps at the end are left out. */
export function cleanDoc({ content = [] }: EditorNode): PageDoc {
  const blocks = content.flatMap(blockOf);
  while (isEmptyLine(blocks.at(-1))) {
    blocks.pop();
  }
  return { type: 'doc', content: blocks };
}

/** What a page without a title of its own is called: its first heading. */
export function firstHeading({ content }: PageDoc): string {
  const heading = content.find((block) => block.type === 'heading');
  const words = heading?.type === 'heading' ? (heading.content ?? []) : [];
  return words.map((part) => (part.type === 'text' ? part.text : ' ')).join('');
}
