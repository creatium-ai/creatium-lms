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
import { tableOf, type PageTable } from './page-table.js';

export const MAX_PICTURE_TEXT_LENGTH = 300;
export const MAX_BUTTON_LENGTH = 80;
/** The title of the lesson is the first heading of its page, so these come under it. */
export const PAGE_HEADING_LEVELS = [2, 3] as const;
/** How much of the page a picture takes. One without a size is as large as it can be. */
export const PICTURE_SIZES = ['small', 'medium', 'full'] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];
/** Beside the words, which go around it. Without one, a picture has its lines to itself. */
export const PICTURE_SIDES = ['start', 'end'] as const;
export type PictureSide = (typeof PICTURE_SIDES)[number];

export const MAX_EMBED_TITLE_LENGTH = 200;
/** How high another site stands in a page. One without a height is of the middle one. */
export const EMBED_HEIGHTS = ['small', 'medium', 'tall'] as const;
export type EmbedHeight = (typeof EMBED_HEIGHTS)[number];

export interface PagePicture {
  type: 'image';
  attrs: {
    pictureId: string;
    alt: string;
    /** Keep the author's words for later, but use an empty alt while checked. */
    decorative?: boolean;
    size?: PictureSize;
    side?: PictureSide;
    caption?: string;
  };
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
  /** The headings of the page, to go to one. It holds nothing: they are read from the page. */
  | { type: 'contents' }
  | PagePicture
  | PageButton
  | PageNote
  | PageTable
  | PageFold
  | PageEmbed
  | PagePackage
  | { type: 'video'; attrs: { url: string } };
const picture = z.strictObject({
  type: z.literal('image'),
  attrs: z
    .strictObject({
      pictureId: z.guid(),
      alt: PageText.max(MAX_PICTURE_TEXT_LENGTH).or(z.literal('')),
      decorative: z.boolean().optional(),
      size: z.enum(PICTURE_SIZES).optional(),
      side: z.enum(PICTURE_SIDES).optional(),
      caption: PageText.max(MAX_PICTURE_TEXT_LENGTH).optional(),
    })
    .refine(({ side, size }) => !side || size === 'small' || size === 'medium', {
      path: ['side'],
      message: 'A full-width picture has no room for text beside it.',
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
    z.strictObject({ type: z.literal('contents') }),
    picture,
    buttonTo(href),
    z.strictObject({ type: z.literal('video'), attrs: z.strictObject({ url: framed }) }),
    embedOf(framed),
    z.strictObject({ type: z.literal('package') }),
  ]);
  const list = listOf(paragraph, MAX_LIST_DEPTH);
  return z.union([plain, list, tableOf(paragraph), ...boxesOf(paragraph, list)]);
}
