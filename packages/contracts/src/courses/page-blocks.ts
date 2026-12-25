import { z } from 'zod';
import {
  lineLook,
  listOf,
  MAX_LIST_DEPTH,
  PageText,
  paragraphWith,
  type LineLook,
  type PageInline,
  type PageList,
  type PageParagraph,
  type Paragraph,
} from './page-lines.js';

export const MAX_PICTURE_TEXT_LENGTH = 300;
export const MAX_BUTTON_LENGTH = 80;
export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 12;
/** The title of the lesson is the first heading of its page, so these come under it. */
export const PAGE_HEADING_LEVELS = [2, 3] as const;
/** How much of the page a picture takes. One without a size is as large as it can be. */
export const PICTURE_SIZES = ['small', 'medium', 'full'] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];

export const MAX_EMBED_TITLE_LENGTH = 200;
/** How high another site stands in a page. One without a height is of the middle one. */
export const EMBED_HEIGHTS = ['small', 'medium', 'tall'] as const;
export type EmbedHeight = (typeof EMBED_HEIGHTS)[number];

export interface PagePicture {
  type: 'image';
  attrs: { pictureId: string; alt: string; size?: PictureSize; caption?: string };
}
export interface PageButton {
  type: 'button';
  attrs: { label: string; url: string };
}
/** Another site in a frame, by its address alone: no code of an author is ever kept. */
export interface PageEmbed {
  type: 'embed';
  attrs: { url: string; title: string; height?: EmbedHeight };
}
/** Something to stand out from the words around it. */
export interface PageNote {
  type: 'note';
  content: (PageParagraph | PageList)[];
}
/** It holds lines only, so no table is in a table. Each row has as many cells as the others. */
export interface PageTable {
  type: 'table';
  content: {
    type: 'tableRow';
    content: { type: 'tableHeader' | 'tableCell'; content: PageParagraph[] }[];
  }[];
}
/** Closed until it is pressed: a title, and what opens under it. */
export interface PageFold {
  type: 'details';
  content: [
    { type: 'detailsSummary'; content?: { type: 'text'; text: string }[] },
    { type: 'detailsContent'; content: (PageParagraph | PageList)[] },
  ];
}
export type PageBlock =
  | PageParagraph
  | PageList
  | {
      type: 'heading';
      attrs: LineLook & { level: (typeof PAGE_HEADING_LEVELS)[number] };
      content?: PageInline[];
    }
  | { type: 'blockquote'; content: PageParagraph[] }
  | { type: 'horizontalRule' }
  | PagePicture
  | PageButton
  | PageNote
  | PageTable
  | PageFold
  | PageEmbed
  | { type: 'video'; attrs: { url: string } };
const picture = z.strictObject({
  type: z.literal('image'),
  attrs: z.strictObject({
    pictureId: z.guid(),
    alt: PageText.max(MAX_PICTURE_TEXT_LENGTH).or(z.literal('')),
    size: z.enum(PICTURE_SIZES).optional(),
    caption: PageText.max(MAX_PICTURE_TEXT_LENGTH).optional(),
  }),
});

const buttonTo = (url: z.ZodType<string, string>) =>
  z.strictObject({
    type: z.literal('button'),
    attrs: z.strictObject({ label: PageText.max(MAX_BUTTON_LENGTH).regex(/\S/), url }),
  });

/** It says nothing of what the frame may use: that is not for a page to decide. */
const embedOf = (url: z.ZodType<string, string>) =>
  z.strictObject({
    type: z.literal('embed'),
    attrs: z.strictObject({
      url,
      title: PageText.max(MAX_EMBED_TITLE_LENGTH).regex(/\S/),
      height: z.enum(EMBED_HEIGHTS).optional(),
    }),
  });

function tableOf(paragraph: Paragraph) {
  const cell = z.strictObject({
    type: z.enum(['tableHeader', 'tableCell']),
    content: z.array(paragraph).min(1),
  });
  const row = z.strictObject({
    type: z.literal('tableRow'),
    content: z.array(cell).min(1).max(MAX_TABLE_COLUMNS),
  });
  return z.strictObject({
    type: z.literal('table'),
    content: z
      .array(row)
      .min(1)
      .max(MAX_TABLE_ROWS)
      .refine(
        (rows) => rows.every(({ content }) => content.length === rows[0]?.content.length),
        'Every row has as many cells as the others',
      ),
  });
}

/** A note and a fold-out hold lines and lists, and no box of any kind. */
function boxesOf(paragraph: Paragraph, list: ReturnType<typeof listOf>) {
  const content = z.array(z.union([paragraph, list])).min(1);
  const title = z.strictObject({
    type: z.literal('detailsSummary'),
    content: z.array(z.strictObject({ type: z.literal('text'), text: PageText })).optional(),
  });
  const body = z.strictObject({ type: z.literal('detailsContent'), content });
  return [
    z.strictObject({ type: z.literal('note'), content }),
    z.strictObject({ type: z.literal('details'), content: z.tuple([title, body]) }),
  ] as const;
}

/** What a page can hold, with its links and what it frames held to these addresses. */
export function blockWith(href: z.ZodType<string, string>, framed: z.ZodType<string, string>) {
  const { inline, paragraph } = paragraphWith(href);
  const plain = z.discriminatedUnion('type', [
    paragraph,
    z.strictObject({
      type: z.literal('heading'),
      attrs: z.strictObject({ level: z.literal(PAGE_HEADING_LEVELS), ...lineLook }),
      content: z.array(inline).optional(),
    }),
    z.strictObject({ type: z.literal('blockquote'), content: z.array(paragraph).min(1) }),
    z.strictObject({ type: z.literal('horizontalRule') }),
    picture,
    buttonTo(href),
    z.strictObject({ type: z.literal('video'), attrs: z.strictObject({ url: framed }) }),
    embedOf(framed),
  ]);
  const list = listOf(paragraph, MAX_LIST_DEPTH);
  return z.union([plain, list, tableOf(paragraph), ...boxesOf(paragraph, list)]);
}
