import {
  ContentUrl,
  MAX_BUTTON_LENGTH,
  MAX_LIST_DEPTH,
  MAX_PICTURE_TEXT_LENGTH,
  type PageBlock,
  type PageDoc,
  type PageInline,
  type PageList,
  type PageListItem,
  type PageMark,
  type PageParagraph,
  type PagePicture,
} from '@open-lms/contracts';
import { tableOf } from './clean-table';

/** A part of what the editor holds. It adds things of its own, which are not kept. */
export interface EditorNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: EditorNode[];
}

const PLAIN_MARKS = ['bold', 'italic', 'underline'] as const;
const UNKEPT = /[\0\p{Cs}]/gu;

function markOf({ type, attrs }: NonNullable<EditorNode['marks']>[number]): PageMark[] {
  if (type === 'link') {
    const href = ContentUrl.safeParse(attrs?.href);
    return href.success ? [{ type, attrs: { href: href.data } }] : [];
  }
  return PLAIN_MARKS.filter((plain) => plain === type).map((plain) => ({ type: plain }));
}

function inlineOf(node: EditorNode): PageInline[] {
  if (node.type === 'hardBreak') {
    return [{ type: 'hardBreak' }];
  }
  const text = node.text?.replace(UNKEPT, '');
  if (node.type !== 'text' || !text) {
    return [];
  }
  const marks = (node.marks ?? []).flatMap(markOf);
  return [{ type: 'text', text, ...(marks.length > 0 ? { marks } : {}) }];
}

const wordsOf = ({ content = [] }: EditorNode): { content?: PageInline[] } => {
  const words = content.flatMap(inlineOf);
  return words.length > 0 ? { content: words } : {};
};

const paragraphOf = (node: EditorNode): PageParagraph => ({
  type: 'paragraph',
  ...wordsOf(node),
});

const isList = ({ type }: EditorNode): boolean => type === 'bulletList' || type === 'orderedList';

/** The items of a list. What is in a list too deep to keep comes up into the one around it. */
function itemsOf({ content = [] }: EditorNode, depth: number): PageListItem[] {
  return content.flatMap((item) => {
    const parts = item.content ?? [];
    const kept = parts.flatMap((part): PageListItem['content'] => {
      if (!isList(part)) {
        return [paragraphOf(part)];
      }
      return depth > 1 ? [listOf(part, depth - 1)] : [];
    });
    const raised = depth > 1 ? [] : parts.filter(isList).flatMap((part) => itemsOf(part, depth));
    const own: PageListItem = {
      type: 'listItem',
      content: kept.length > 0 ? kept : [{ type: 'paragraph' }],
    };
    return [own, ...raised];
  });
}

const listOf = (node: EditorNode, depth: number): PageList => ({
  type: node.type === 'orderedList' ? 'orderedList' : 'bulletList',
  content: itemsOf(node, depth),
});

const textOf = (value: unknown, most: number): string =>
  typeof value === 'string' ? value.replace(UNKEPT, '').slice(0, most).replace(UNKEPT, '') : '';

/** The size and the words under it are only kept when they are not what a picture has anyway. */
function pictureOf(attrs: Record<string, unknown>): PagePicture[] {
  const { pictureId, size } = attrs;
  const caption = textOf(attrs.caption, MAX_PICTURE_TEXT_LENGTH);
  return typeof pictureId === 'string'
    ? [
        {
          type: 'image',
          attrs: {
            pictureId,
            alt: textOf(attrs.alt, MAX_PICTURE_TEXT_LENGTH),
            ...(size === 'small' || size === 'medium' ? { size } : {}),
            ...(caption.trim() ? { caption } : {}),
          },
        },
      ]
    : [];
}

function buttonOf(attrs: Record<string, unknown>): PageBlock[] {
  const label = textOf(attrs.label, MAX_BUTTON_LENGTH);
  const url = ContentUrl.safeParse(attrs.url);
  return label.trim() && url.success ? [{ type: 'button', attrs: { label, url: url.data } }] : [];
}

function mediaOf({ type, attrs = {} }: EditorNode): PageBlock[] {
  switch (type) {
    case 'image':
      return pictureOf(attrs);
    case 'button':
      return buttonOf(attrs);
    case 'video':
      return typeof attrs.url === 'string' ? [{ type, attrs: { url: attrs.url } }] : [];
    default:
      return [];
  }
}

const headingOf = (node: EditorNode): PageBlock => ({
  type: 'heading',
  attrs: { level: node.attrs?.level === 3 ? 3 : 2 },
  ...wordsOf(node),
});

/** The lines and lists in a part that holds only those. */
const partsOf = (content: EditorNode[]) =>
  content.map((part) => (isList(part) ? listOf(part, MAX_LIST_DEPTH) : paragraphOf(part)));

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
    ? [listOf(node, MAX_LIST_DEPTH)]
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
    case 'blockquote':
    case 'note':
      return groupOf(node);
    case 'table':
      return tableOf(node, paragraphOf);
    case 'details':
      return [foldOf(node)];
    case 'horizontalRule':
      return [{ type: 'horizontalRule' }];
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
