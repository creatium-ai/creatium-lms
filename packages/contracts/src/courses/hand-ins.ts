import { z } from 'zod';
import { CourseParams } from './course.js';
import { HAND_IN_FILE_LIMITS, HandInFile } from './hand-in-files.js';
import { pageOf, PageQuery } from './paging.js';
import { LinkHandIn, TextHandIn } from './peer-review.js';
import { SeenText } from './plain-text.js';

export const MAX_SCORE = 100;
const Score = z.int().min(0).max(MAX_SCORE);
const Decision = z.enum(['accept', 'revise']);
const Timestamp = z.iso.datetime();
/** From before the learner began to renew their certificate. It says nothing of the round that runs. */
const EarlierRound = z.literal(true).optional();

export const HandedInWork = z.discriminatedUnion('format', [TextHandIn, LinkHandIn]);
export type HandedInWork = z.infer<typeof HandedInWork>;

/** `id` is made by the page. Sent again with it, the same work is handed in once. */
export const HandInWorkBody = z.strictObject({
  id: z.guid(),
  work: HandedInWork,
  /** Files that were kept for it. Any other one that was kept and not handed in is thrown away. */
  files: z.array(z.guid()).max(HAND_IN_FILE_LIMITS.files).optional(),
});
export type HandInWorkBody = z.infer<typeof HandInWorkBody>;

/** One version of someone's work. A newer one never takes its place. */
export const HandIn = z.object({
  id: z.guid(),
  /** 1 for the first version. */
  number: z.int().min(1),
  work: z.discriminatedUnion('format', [
    z.object({ format: z.literal('text'), text: z.string() }),
    z.object({ format: z.literal('link'), url: z.string() }),
  ]),
  /** Left out where there are none. */
  files: z.array(HandInFile).optional(),
  handedInAt: Timestamp,
  earlierRound: EarlierRound,
  /** Null while it waits for a trainer. The score changes no skill level. */
  review: z
    .object({
      decision: Decision,
      comment: z.string().nullable(),
      score: Score.nullable(),
      reviewedAt: Timestamp,
    })
    .nullable(),
});
export type HandIn = z.infer<typeof HandIn>;

/** What the caller handed in for one assignment in every round, the newest version first. */
export const MyHandIns = z.object({
  items: z.array(HandIn),
  /** Kept for the next version and not handed in. Left out where there are none. */
  files: z.array(HandInFile).optional(),
  /** In this round nothing waits for a trainer, and nothing was accepted. */
  canHandIn: z.boolean(),
});
export type MyHandIns = z.infer<typeof MyHandIns>;

export const HandInState = z.enum(['waiting', 'accepted', 'revise']);
export type HandInState = z.infer<typeof HandInState>;

/** Those that wait come with the oldest first, and the reviewed ones with the newest first. */
export const HandInsQuery = PageQuery.extend({
  show: z.enum(['waiting', 'reviewed']).default('waiting'),
});
export type HandInsQuery = z.infer<typeof HandInsQuery>;

const Learner = z.object({
  id: z.guid(),
  name: z.string().nullable(),
  /** Only for someone without a name. */
  email: z.string().nullable(),
});
const Lesson = z.object({ id: z.guid(), title: z.string() });

/** The newest version of one learner's work for one assignment. */
export const HandInRow = z.object({
  id: z.guid(),
  number: z.int().min(1),
  state: HandInState,
  handedInAt: Timestamp,
  learner: Learner,
  lesson: Lesson,
  earlierRound: EarlierRound,
});
export type HandInRow = z.infer<typeof HandInRow>;

export const CourseHandIns = pageOf(HandInRow).extend({
  /** How many assignments the course has now. With none there is nothing to show. */
  assignments: z.int().min(0),
});
export type CourseHandIns = z.infer<typeof CourseHandIns>;

export const HandInParams = CourseParams.extend({ handInId: z.guid() });
export type HandInParams = z.infer<typeof HandInParams>;

/** One learner's work for one assignment, for whoever reviews it. */
export const HandInForReview = z.object({
  learner: Learner,
  lesson: Lesson.extend({ instructions: z.string() }),
  earlierRound: EarlierRound,
  /** Every version, the newest first. Only the newest can be reviewed, and only once. */
  versions: z.array(HandIn).min(1),
  /** The newest version waits, and the caller may answer it. */
  canReview: z.boolean(),
});
export type HandInForReview = z.infer<typeof HandInForReview>;

export const ReviewHandInBody = z
  .strictObject({
    decision: Decision,
    comment: SeenText.nullable().default(null),
    score: Score.nullable().default(null),
  })
  .refine(({ decision, comment }) => decision === 'accept' || comment !== null, {
    path: ['comment'],
    message: 'Say what to change',
  });
export type ReviewHandInBody = z.infer<typeof ReviewHandInBody>;
