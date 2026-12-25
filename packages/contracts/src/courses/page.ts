import { z } from 'zod';
import { ContentUrl } from './content.js';

/** As JSON. A page of text is a few thousand characters; pictures are only named in it. */
export const MAX_PAGE_LENGTH = 200_000;
export const MAX_PAGE_PICTURES = 50;
export const MAX_PAGE_VIDEOS = 20;
export const MAX_PICTURE_TEXT_LENGTH = 300;
/** A list in a list in a list. What is deeper is refused, so no page can nest without end. */
export const MAX_LIST_DEPTH = 5;
/** The title of the lesson is the first heading of its page, so these come under it. */
export const PAGE_HEADING_LEVELS = [2, 3] as const;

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
  | { type: 'image'; attrs: { pictureId: string; alt: string } }
  | { type: 'video'; attrs: { url: string } };
/** What someone wrote: a tree of named parts. It is never HTML, and nothing in it is. */
export interface PageDoc {
  type: 'doc';
  content: PageBlock[];
}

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

function blockWith(href: z.ZodType<string, string>, video: z.ZodType<string, string>) {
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
    z.strictObject({
      type: z.literal('image'),
      attrs: z.strictObject({
        pictureId: z.guid(),
        alt: PageText.max(MAX_PICTURE_TEXT_LENGTH).or(z.literal('')),
      }),
    }),
    z.strictObject({ type: z.literal('video'), attrs: z.strictObject({ url: video }) }),
  ]);
  return z.union([plain, listOf(paragraph, MAX_LIST_DEPTH)]);
}

const docWith = (
  href: z.ZodType<string, string>,
  video: z.ZodType<string, string>,
): z.ZodType<PageDoc, PageDoc> =>
  z.strictObject({ type: z.literal('doc'), content: z.array(blockWith(href, video)) });

const countOf = ({ content }: PageDoc, type: PageBlock['type']): number =>
  content.filter((block) => block.type === type).length;

/** A browser shows no http page inside an https one, and a video plays inside the page. */
export const PageVideoUrl = ContentUrl.refine((url) => url.startsWith('https:'), {
  message: 'Give an https address',
});

/** A page as its author sends it. Every address in it is one a browser can open. */
export const PageDocInput = docWith(ContentUrl, PageVideoUrl)
  .refine((doc) => JSON.stringify(doc).length <= MAX_PAGE_LENGTH, 'The page is too long')
  .refine((doc) => countOf(doc, 'image') <= MAX_PAGE_PICTURES, 'The page has too many pictures')
  .refine((doc) => countOf(doc, 'video') <= MAX_PAGE_VIDEOS, 'The page has too many videos');

/**
 * A page as it is kept. It is read by this shape each time it is sent on, so a row that did not
 * come in through the API, as one moved from another server, reaches no one with an address that
 * runs something. What a new address must be can get stricter; what is kept stays readable.
 */
export const PageDoc = docWith(
  z.string().regex(/^https?:\/\//i, 'Not the address of a web page'),
  z.string().regex(/^https:\/\//i, 'Not the https address of a video'),
);

export const pagePictures = ({ content }: PageDoc): string[] => [
  ...new Set(
    content.flatMap((block) =>
      block.type === 'image' ? [block.attrs.pictureId.toLowerCase()] : [],
    ),
  ),
];

export const PageParams = z.object({ pageId: z.guid() });
export type PageParams = z.infer<typeof PageParams>;

/** One more after each save. A save sends back the one it started from. */
const Revision = z.int().min(1);

/** What is written in a lesson. An item of a course or of the library names it by `id`. */
export const LessonPage = z.object({ id: z.guid(), revision: Revision, doc: PageDoc });
export type LessonPage = z.infer<typeof LessonPage>;

export const AddPageBody = z.strictObject({ doc: PageDocInput });
export type AddPageBody = z.infer<typeof AddPageBody>;

/**
 * Answers 409 `page_changed` when `revision` is not the current one, and `conflict` for a page of
 * a published course: learners are reading it, so a change to it goes into a new page.
 */
export const SavePageBody = z.strictObject({ revision: Revision, doc: PageDocInput });
export type SavePageBody = z.infer<typeof SavePageBody>;

export const SavedPage = LessonPage.pick({ id: true, revision: true });
export type SavedPage = z.infer<typeof SavedPage>;

export const LessonPictureParams = z.object({ pictureId: z.guid() });
export type LessonPictureParams = z.infer<typeof LessonPictureParams>;

export const LessonPicture = z.object({ id: z.guid() });
export type LessonPicture = z.infer<typeof LessonPicture>;
