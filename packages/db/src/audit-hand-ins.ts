import { id, oneOf } from './audit-roles.js';
import { HAND_IN_DECISIONS } from './schema.js';

/** Whose work, in which course, and the answer. What was written is never in the record. */
export type HandInReviewed = { courseId: string; decision: (typeof HAND_IN_DECISIONS)[number] };

export const handInReviewed = ({ courseId, decision }: HandInReviewed): HandInReviewed => ({
  courseId: id(courseId),
  decision: oneOf(HAND_IN_DECISIONS, decision, 'an answer to a hand-in'),
});

/** Whose work, and in which course. Who reviews it is not in the record: learners are told no names. */
export type PeerReviewChanged = { courseId: string };

export const peerReviewChanged = ({ courseId }: PeerReviewChanged): PeerReviewChanged => ({
  courseId: id(courseId),
});
