import { z } from 'zod';
import { manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { searchText } from './search-text.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';

const id = z.guid();
const time = z.string();
const count = z.int().nonnegative();
const nextCursor = z.string().nullable();
export const MAX_COMMUNITY_TITLE = 120;
export const MAX_COMMUNITY_TEXT = 5000;
/** How many posts stay at the top of one list. */
export const MAX_PINNED_POSTS = 3;
/** What a refusal names: nobody can reply any more, or as many posts as can be are pinned. */
export const COMMUNITY_POST_CLOSED = 'closed';
export const PINS_FULL = 'pinned';

export const CommunityTitle = z
  .string()
  .trim()
  .min(1)
  .max(MAX_COMMUNITY_TITLE)
  .refine(oneLine, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);
/** Plain text. A link in it is only text, too: the page makes it one. */
export const CommunityText = z
  .string()
  .trim()
  .min(1)
  .max(MAX_COMMUNITY_TEXT)
  .refine(manyLines, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);

/** `id` is made by the writer, so sending again after a lost answer adds nothing. */
const made = { id: id.toLowerCase(), text: CommunityText };
/** `courseId`: the course whose space it goes in. Left out: the space of the whole company. */
export const CreateCommunityPostBody = z.strictObject({
  ...made,
  title: CommunityTitle,
  courseId: id.optional(),
});
export type CreateCommunityPostBody = z.infer<typeof CreateCommunityPostBody>;
export const CreateCommunityReplyBody = z.strictObject(made);
export type CreateCommunityReplyBody = z.infer<typeof CreateCommunityReplyBody>;
/** Only a post has a title. `version` is the one the writer saw. */
export const EditCommunityBody = z.strictObject({
  title: CommunityTitle.optional(),
  text: CommunityText,
  version: z.int().positive(),
});
export type EditCommunityBody = z.infer<typeof EditCommunityBody>;
export const CommunityWritten = z.object({ id });
export type CommunityWritten = z.infer<typeof CommunityWritten>;

const page = {
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(512).optional(),
};
/** `search` finds a few letters anywhere in the title, the text or a reply. */
export const CommunityQuery = z.strictObject({
  ...page,
  search: searchText(100).optional(),
  courseId: id.optional(),
});
export type CommunityQuery = z.infer<typeof CommunityQuery>;
export const CommunityRepliesQuery = z.strictObject({
  ...page,
  limit: page.limit.default(50),
});
export type CommunityRepliesQuery = z.infer<typeof CommunityRepliesQuery>;
export const CommunityParams = z.object({ id });
export const CourseDiscussionParams = z.object({ courseId: id });

/** Never an email address. No name: somebody who has none. Null: a former member. */
export const CommunityAuthor = z.object({ name: z.string().nullable() }).nullable();
export type CommunityAuthor = z.infer<typeof CommunityAuthor>;

/** The course whose space it is. Left out: the space of the whole company. */
const course = z.object({ id, title: z.string() }).optional();

const head = {
  id,
  title: z.string(),
  author: CommunityAuthor,
  mine: z.boolean(),
  at: time,
  replies: count,
  closed: z.boolean(),
  pinned: z.boolean(),
};
/** `activeAt`: when the post or its newest reply was written. */
export const CommunityPostRow = z.object({ ...head, activeAt: time });
export type CommunityPostRow = z.infer<typeof CommunityPostRow>;
export const CommunityPosts = z.object({
  course,
  /** The reader may pin, close and remove here. */
  moderates: z.boolean(),
  /** Only on the first page, and not in a search. They are never among the others. */
  pinned: z.array(CommunityPostRow),
  items: z.array(CommunityPostRow),
  nextCursor,
});
export type CommunityPosts = z.infer<typeof CommunityPosts>;

const written = { text: z.string(), edited: z.boolean(), version: z.int().positive() };
export const CommunityReply = z.object({
  ...written,
  id,
  author: CommunityAuthor,
  mine: z.boolean(),
  at: time,
});
export type CommunityReply = z.infer<typeof CommunityReply>;
/** The oldest reply first. */
export const CommunityPost = z.object({
  ...head,
  ...written,
  course,
  moderates: z.boolean(),
  items: z.array(CommunityReply),
  nextCursor,
});
export type CommunityPost = z.infer<typeof CommunityPost>;

export const ClosedCommunityPostBody = z.strictObject({ closed: z.boolean() });
export const PinnedCommunityPostBody = z.strictObject({ pinned: z.boolean() });

/** One for each reported post or reply, however many people reported it. */
export const CommunityReport = z.object({
  /** Of the reported post or reply. */
  id,
  /** The post to open, which is the same one when the post itself was reported. */
  postId: id,
  /** Of the post. Null for a reply whose post is deleted. */
  title: z.string().nullable(),
  text: z.string(),
  isReply: z.boolean(),
  author: CommunityAuthor,
  people: z.int().positive(),
  /**
   * Set when nobody else can read it any more: its writer deleted it, or it is a reply that went with
   * its post. Keeping it is not possible then: closing the report or removing it ends it for good.
   */
  deleted: z.enum(['by_writer', 'with_post']).nullable(),
  /** It was changed after the first report: what was reported may have been other words. */
  edited: z.boolean(),
  at: time,
});
export type CommunityReport = z.infer<typeof CommunityReport>;
export const CommunityReportsQuery = z.strictObject({ courseId: id.optional() });
/** The oldest first, at most fifty. Closing one makes room for the next. */
export const CommunityReports = z.object({ items: z.array(CommunityReport) });
export type CommunityReports = z.infer<typeof CommunityReports>;

/** The switch of the company, and that of the space of one course. */
export const CommunitySettings = z.strictObject({
  enabled: z.boolean(),
  version: z.int().nonnegative(),
});
export type CommunitySettings = z.infer<typeof CommunitySettings>;
