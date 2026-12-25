import { z } from 'zod';

export const MAX_PICTURE_TEXT_LENGTH = 300;
export const MAX_BUTTON_LENGTH = 80;
export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 12;
/** A list in a list in a list. What is deeper is refused, so no page can nest without end. */
export const MAX_LIST_DEPTH = 5;
/** The title of the lesson is the first heading of its page, so these come under it. */
export const PAGE_HEADING_LEVELS = [2, 3] as const;
/** How much of the page a picture takes. One without a size is as large as it can be. */
export const PICTURE_SIZES = ['small', 'medium', 'full'] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];

export const MAX_EMBED_TITLE_LENGTH = 200;
/** How high another site stands in a page. One without a height is of the middle one. */
export const EMBED_HEIGHTS = ['small', 'medium', 'tall'] as const;
export type EmbedHeight = (typeof EMBED_HEIGHTS)[number];

export type PageMark =
  { type: 'bold' | 'italic' | 'underline' } | { type: 'link'; attrs: { href: string } };
export type PageInline = { type: 'text'; text: string; marks?: PageMark[] } | { type: 'hardBreak' };
export interface PageParagraph {
  type: 'paragraph';
  content?: PageInline[];
}
export interface PageListItem {
  type: 'listItem';
  content: (PageParagraph | PageList)[];
}
export interface PageList {
  type: 'bulletList' | 'orderedList';
  content: PageListItem[];
}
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
/** Where the package of the lesson plays among the words. The lesson has the package, not the page. */
export interface PagePackage {
  type: 'package';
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
      attrs: { level: (typeof PAGE_HEADING_LEVELS)[number] };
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
  | PagePackage
  | { type: 'video'; attrs: { url: string } };
/** Neither a NUL nor half a character: the database keeps neither. */
const PageText = z
  .string()
  .min(1)
  .refine((text) => !/[\0\p{Cs}]/u.test(text), 'Some characters cannot be kept');

const paragraphWith = (href: z.ZodType<string, string>) => {
  const mark = z.discriminatedUnion('type', [
    z.strictObject({ type: z.enum(['bold', 'italic', 'underline']) }),
    z.strictObject({ type: z.literal('link'), attrs: z.strictObject({ href }) }),
  ]);
  const inline = z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal('text'),
      text: PageText,
      marks: z.array(mark).max(4).optional(),
    }),
    z.strictObject({ type: z.literal('hardBreak') }),
  ]);
  return {
    inline,
    paragraph: z.strictObject({
      type: z.literal('paragraph'),
      content: z.array(inline).optional(),
    }),
  };
};

type Paragraph = ReturnType<typeof paragraphWith>['paragraph'];

function listOf(paragraph: Paragraph, depth: number): z.ZodType<PageList, PageList> {
  const part: z.ZodType<PageParagraph | PageList, PageParagraph | PageList> =
    depth > 1 ? z.union([paragraph, listOf(paragraph, depth - 1)]) : paragraph;
  return z.strictObject({
    type: z.enum(['bulletList', 'orderedList']),
    content: z
      .array(z.strictObject({ type: z.literal('listItem'), content: z.array(part).min(1) }))
      .min(1),
  });
}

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
      attrs: z.strictObject({ level: z.literal(PAGE_HEADING_LEVELS) }),
      content: z.array(inline).optional(),
    }),
    z.strictObject({ type: z.literal('blockquote'), content: z.array(paragraph).min(1) }),
    z.strictObject({ type: z.literal('horizontalRule') }),
    picture,
    buttonTo(href),
    z.strictObject({ type: z.literal('video'), attrs: z.strictObject({ url: framed }) }),
    embedOf(framed),
    z.strictObject({ type: z.literal('package') }),
  ]);
  const list = listOf(paragraph, MAX_LIST_DEPTH);
  return z.union([plain, list, tableOf(paragraph), ...boxesOf(paragraph, list)]);
}
