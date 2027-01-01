import { z } from 'zod';
import { validRoutes } from './book-routes.js';
import { Book, validBook } from './book.js';
export * from './book-routes.js';
export * from './book.js';
import { ContentUrl } from './content.js';
import { blockWith, type PageBlock } from './page-blocks.js';
import { PageText } from './page-lines.js';

export * from './page-blocks.js';
export {
  LINE_SIDES,
  LINE_SPACINGS,
  MAX_EQUATION_LENGTH,
  MAX_FOOTNOTE_LENGTH,
  MAX_INDENT,
  MAX_LIST_DEPTH,
  type LineLook,
  type LineSide,
  type LineSpacing,
  type PageCheckItem,
  type PageEquation,
  type PageFootnote,
  type PageInline,
  type PageList,
  type PageListItem,
  type PageParagraph,
} from './page-lines.js';
export * from './page-marks.js';
export {
  columnsOf,
  isEven,
  MAX_COLUMN_WIDTH,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  type CellLook,
  type PageCell,
  type PageTable,
} from './page-table.js';

/** As JSON. A page of text is a few thousand characters; pictures are only named in it. */
export const MAX_PAGE_LENGTH = 200_000;
export const MAX_PAGE_PICTURES = 50;
export const MAX_PAGE_VIDEOS = 20;
export const MAX_PAGE_EMBEDS = 10;
export const MAX_PAGE_PACKAGES = 1;

/** What someone wrote: a tree of named parts. It is never HTML, and nothing in it is. */
export interface PageDoc {
  type: 'doc';
  content: PageBlock[];
  book?: Book | undefined;
}

const docWith = (
  href: z.ZodType<string, string>,
  framed: z.ZodType<string, string>,
): z.ZodType<PageDoc, PageDoc> =>
  z
    .strictObject({
      type: z.literal('doc'),
      content: z.array(blockWith(href, framed)),
      book: Book.optional(),
    })
    .refine(validBook, 'Check the chapter titles and order')
    .refine(
      ({ book }) => !book || validRoutes(book.chapters),
      'A choice leads to a chapter that is not there',
    )
    .refine(
      (doc) => !doc.book || countOf(doc, 'package') === 0,
      'Books cannot contain SCORM packages',
    );

const countOf = ({ content }: PageDoc, type: PageBlock['type']): number =>
  content.filter((block) => block.type === type).length;

// Each chapter is a subset, so the same ceilings hold for both.
function withinLimits(doc: PageDoc): boolean {
  return (
    JSON.stringify(doc).length <= MAX_PAGE_LENGTH &&
    countOf(doc, 'image') <= MAX_PAGE_PICTURES &&
    countOf(doc, 'video') <= MAX_PAGE_VIDEOS &&
    countOf(doc, 'embed') <= MAX_PAGE_EMBEDS
  );
}

/** A browser shows no http page inside an https one, and videos and embeds are inside the page. */
export const PageVideoUrl = ContentUrl.refine((url) => url.startsWith('https:'), {
  message: 'Give an https address',
});

/** A page as its author sends it. Every address in it is one a browser can open. */
export const PageDocInput = docWith(ContentUrl, PageVideoUrl)
  .refine((doc) => JSON.stringify(doc).length <= MAX_PAGE_LENGTH, 'The page is too long')
  .refine((doc) => countOf(doc, 'image') <= MAX_PAGE_PICTURES, 'The page has too many pictures')
  .refine((doc) => countOf(doc, 'video') <= MAX_PAGE_VIDEOS, 'The page has too many videos')
  .refine((doc) => countOf(doc, 'embed') <= MAX_PAGE_EMBEDS, 'The page has too many embeds')
  .refine((doc) => countOf(doc, 'package') <= MAX_PAGE_PACKAGES, 'The page has two packages');

/**
 * A page as it is kept. It is read by this shape each time it is sent on, so a row that did not
 * come in through the API, as one moved from another server, reaches no one with an address that
 * runs something. What a new address must be can get stricter; what is kept stays readable.
 */
export const PageDoc = docWith(
  z.string().regex(/^https?:\/\//i, 'Not the address of a web page'),
  z.string().regex(/^https:\/\//i, 'Not an https address'),
).refine((doc) => !doc.book || withinLimits(doc), 'The book exceeds the page limits');

export const pagePictures = ({ content }: PageDoc): string[] => [
  ...new Set(
    content.flatMap((block) =>
      block.type === 'image' ? [block.attrs.pictureId.toLowerCase()] : [],
    ),
  ),
];

/** Whether the page says where the package of its lesson plays. */
export const hasPackage = (doc: PageDoc): boolean => countOf(doc, 'package') > 0;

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
export const SavePageBody = z.strictObject({
  revision: Revision,
  doc: PageDocInput,
  keepPrevious: z
    .boolean()
    .optional()
    .describe('Keep the previous page as a separate version even during the same editing session.'),
});
export type SavePageBody = z.infer<typeof SavePageBody>;

export const SavedPage = LessonPage.pick({ id: true, revision: true });
export type SavedPage = z.infer<typeof SavedPage>;

export const PageVersionParams = PageParams.extend({ versionId: z.guid() });
export const RestorePageBody = SavePageBody.pick({ revision: true });
const Version = z.object({
  id: z.guid(),
  writtenAt: z.iso.datetime(),
  authorName: z.string().nullable(),
});
export const PageVersions = z.object({ versions: z.array(Version).max(50) });
export type PageVersions = z.infer<typeof PageVersions>;
export const PageVersion = z.object({
  doc: PageDoc.refine((doc) => JSON.stringify(doc).length <= MAX_PAGE_LENGTH),
});
export type PageVersion = z.infer<typeof PageVersion>;

/** A suggestion for an empty page. Only the author can turn it into page content. */
export const MAX_PAGE_TOPIC = 500;
export const PageDraftBody = z.strictObject({ topic: PageText.trim().min(1).max(MAX_PAGE_TOPIC) });
export const PageDraftStatus = z.object({ available: z.boolean() });
export const PageDraft = z.object({
  paragraphs: z.array(PageText.max(2000).regex(/\S/)).min(1).max(40),
});
export type PageDraft = z.infer<typeof PageDraft>;

/** A written lesson in short, for whoever is reading it. Nobody keeps it. */
export const PageExplanation = PageDraft;
export type PageExplanation = z.infer<typeof PageExplanation>;

export const LessonPictureParams = z.object({ pictureId: z.guid() });
export type LessonPictureParams = z.infer<typeof LessonPictureParams>;

export const LessonPicture = z.object({ id: z.guid() });
export type LessonPicture = z.infer<typeof LessonPicture>;
