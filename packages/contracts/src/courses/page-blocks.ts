import { z } from 'zod';

export const MAX_PICTURE_TEXT_LENGTH = 300;
export const MAX_BUTTON_LENGTH = 80;
/** A list in a list in a list. What is deeper is refused, so no page can nest without end. */
export const MAX_LIST_DEPTH = 5;
/** The title of the lesson is the first heading of its page, so these come under it. */
export const PAGE_HEADING_LEVELS = [2, 3] as const;
/** How much of the page a picture takes. One without a size is as large as it can be. */
export const PICTURE_SIZES = ['small', 'medium', 'full'] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];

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
/** Something to stand out from the words around it. */
export interface PageNote {
  type: 'note';
  content: (PageParagraph | PageList)[];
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

/** What a page can hold, with its links and its videos held to these addresses. */
export function blockWith(href: z.ZodType<string, string>, video: z.ZodType<string, string>) {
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
    z.strictObject({ type: z.literal('video'), attrs: z.strictObject({ url: video }) }),
  ]);
  const list = listOf(paragraph, MAX_LIST_DEPTH);
  const note = z.strictObject({
    type: z.literal('note'),
    content: z.array(z.union([paragraph, list])).min(1),
  });
  return z.union([plain, list, note]);
}
