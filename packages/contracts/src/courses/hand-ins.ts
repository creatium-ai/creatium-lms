import { z } from 'zod';
import { CourseParams } from './course.js';
import { AttemptParams } from './attempt.js';
import { ContentUrl } from './content.js';
import { HAND_IN_FILE_LIMITS, HandInFile } from './hand-in-files.js';
import { pageOf, PageQuery } from './paging.js';
import { PeerAnswer, PeerStep, ReceivedReview } from './peer-review.js';
import { SeenText } from './plain-text.js';

export const MAX_SCORE = 100;
const Score = z.int().min(0).max(MAX_SCORE);
const Decision = z.enum(['accept', 'revise']);
const Timestamp = z.iso.datetime();
/** From before the learner began to renew their certificate. It says nothing of the round that runs. */
const EarlierRound = z.literal(true).optional();

const TextHandIn = z.strictObject({ format: z.literal('text'), text: SeenText });
const LinkHandIn = z.strictObject({ format: z.literal('link'), url: ContentUrl });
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

const Work = z.discriminatedUnion('format', [
  z.object({ format: z.literal('text'), text: z.string() }),
  z.object({ format: z.literal('link'), url: z.string() }),
]);

/** One version of someone's work. A newer one never takes its place. */
export const HandIn = z.object({
  id: z.guid(),
  /** 1 for the first version. */
  number: z.int().min(1),
  work: Work,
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
  /** What other learners said of it, where they review. Left out without any. */
  reviews: z.array(ReceivedReview).optional(),
});
export type HandIn = z.infer<typeof HandIn>;

/** Where the caller is with the reviews of an assignment that learners review. */
export const MyPeerReviews = z.object({
  next: PeerStep,
  /** How many reviews each person gives and each work gets. */
  asked: z.int().min(1),
  given: z.int().min(0),
  got: z.int().min(0),
  /** They gave theirs, and the work of somebody else still lacks one. */
  canGiveMore: z.boolean(),
  /** The one work they review now. It never says whose it is. */
  toReview: z.object({ id: z.guid(), work: Work }).nullable(),
});
export type MyPeerReviews = z.infer<typeof MyPeerReviews>;

/** What the caller handed in for one assignment in every round, the newest version first. */
export const MyHandIns = z.object({
  items: z.array(HandIn),
  /** Kept for the next version and not handed in. Left out where there are none. */
  files: z.array(HandInFile).optional(),
  /** In this round nothing waits for a trainer, and nothing was accepted. */
  canHandIn: z.boolean(),
  /** Left out where a trainer reviews. */
  peer: MyPeerReviews.optional(),
});
export type MyHandIns = z.infer<typeof MyHandIns>;

/** `reviewed`: by as many learners as it takes. A trainer can still decide. */
export const HandInState = z.enum(['waiting', 'accepted', 'revise', 'reviewed']);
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
  /** How many reviews of learners it has, of those it gets. */
  peer: z.object({ got: z.int().min(0), asked: z.int().min(1) }).optional(),
});
export type HandInRow = z.infer<typeof HandInRow>;

export const CourseHandIns = pageOf(HandInRow).extend({
  /** How many assignments the course has now. With none there is nothing to show. */
  assignments: z.int().min(0),
});
export type CourseHandIns = z.infer<typeof CourseHandIns>;

export const HandInParams = CourseParams.extend({ handInId: z.guid() });
export type HandInParams = z.infer<typeof HandInParams>;

export const PeerReviewParams = HandInParams.extend({ reviewId: z.guid() });
export type PeerReviewParams = z.infer<typeof PeerReviewParams>;
export const MyPeerReviewParams = AttemptParams.extend({ reviewId: z.guid() });
export type MyPeerReviewParams = z.infer<typeof MyPeerReviewParams>;

/** A review by another learner, for a trainer. Only other trainers see who wrote it. */
export const PeerReviewForTrainer = z.object({
  id: z.guid(),
  /** Null on the caller's own work, for someone deleted, or whose progress they may not read. */
  reviewer: Learner.nullable(),
  /** Null while they have not sent it. */
  sentAt: Timestamp.nullable(),
  /** A trainer took it away: it counts for nothing, and the learner no longer sees it. */
  takenAway: z.boolean(),
  answers: z.array(PeerAnswer),
});
export type PeerReviewForTrainer = z.infer<typeof PeerReviewForTrainer>;

/** One learner's work for one assignment, for whoever reviews it. */
export const HandInForReview = z.object({
  learner: Learner,
  lesson: Lesson.extend({ instructions: z.string() }),
  earlierRound: EarlierRound,
  /** Every version, the newest first. Only the newest can be reviewed, and only once. */
  versions: z.array(HandIn).min(1),
  /** The newest version waits, and the caller may answer it. */
  canReview: z.boolean(),
  /** Left out where only a trainer reviews. */
  peer: z
    .object({
      asked: z.int().min(1),
      reviews: z.array(PeerReviewForTrainer),
      /** The caller may take one away. */
      canTakeAway: z.boolean(),
      /** The caller may give the work to one more learner. */
      canGive: z.boolean(),
    })
    .optional(),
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
