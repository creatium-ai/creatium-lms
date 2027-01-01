import { z } from 'zod';
import { lineUpTo, manyLines, NO_CONTROL } from './plain-text.js';

export const DEFAULT_REVIEWS_EACH = 2;
export const MAX_REVIEWS_EACH = 5;
export const MIN_REVIEW_QUESTIONS = 2;
export const MAX_REVIEW_QUESTIONS = 5;
export const MAX_REVIEW_QUESTION_LENGTH = 200;
export const MAX_REVIEW_WORDS = 500;
export const MAX_REVIEW_POINTS = 5;

/** A question is answered in a few words, or with 1 to 5 points. */
export const ReviewAnswerKind = z.enum(['words', 'points']);
export type ReviewAnswerKind = z.infer<typeof ReviewAnswerKind>;

const ReviewQuestion = z.strictObject({
  text: lineUpTo(MAX_REVIEW_QUESTION_LENGTH),
  answer: ReviewAnswerKind,
});

/**
 * An assignment that other learners of the course review, without names on either side. Once work
 * was given out to somebody, this stays as it is.
 */
export const PeerReviewInput = z.strictObject({
  /** How many works each person reviews, and how many reviews each work gets. */
  reviews: z.int().min(1).max(MAX_REVIEWS_EACH).default(DEFAULT_REVIEWS_EACH),
  questions: z
    .array(ReviewQuestion)
    .min(MIN_REVIEW_QUESTIONS)
    .max(MAX_REVIEW_QUESTIONS)
    .refine(
      (all) => new Set(all.map(({ text }) => text.toLowerCase())).size === all.length,
      'Two questions are the same',
    ),
});

export const PeerReviewContent = z.object({
  reviews: z.int(),
  questions: z.array(z.object({ text: z.string(), answer: ReviewAnswerKind })),
});
export type PeerReviewContent = z.infer<typeof PeerReviewContent>;

const Words = z.string().trim().min(1).max(MAX_REVIEW_WORDS).refine(manyLines, NO_CONTROL);
const SentAnswer = z.union([
  z.strictObject({ words: Words }),
  z.strictObject({ points: z.int().min(1).max(MAX_REVIEW_POINTS) }),
]);

/** An answer to each question, in the order of the questions. */
export const SendPeerReviewBody = z.strictObject({
  answers: z.array(SentAnswer).min(MIN_REVIEW_QUESTIONS).max(MAX_REVIEW_QUESTIONS),
});
export type SendPeerReviewBody = z.infer<typeof SendPeerReviewBody>;

/** An answer with its question, as it was asked. */
export const PeerAnswer = z.union([
  z.object({ question: z.string(), words: z.string() }),
  z.object({ question: z.string(), points: z.int() }),
]);
export type PeerAnswer = z.infer<typeof PeerAnswer>;

/** What another learner said of someone's work. It never says who. */
export const ReceivedReview = z.object({ id: z.guid(), answers: z.array(PeerAnswer) });
export type ReceivedReview = z.infer<typeof ReceivedReview>;

/**
 * What a learner does next. `take`: work of somebody else is there. `no_work`: none is, so they
 * come back once more people handed in. `reviews`: their own work waits for its reviews.
 * `trainer`: a trainer asked for changes, and decides from then on.
 */
export const PeerStep = z.enum([
  'hand_in',
  'review',
  'take',
  'no_work',
  'reviews',
  'trainer',
  'done',
]);
export type PeerStep = z.infer<typeof PeerStep>;
