import { id, oneOf } from './audit-roles.js';
import { HAND_IN_DECISIONS } from './schema.js';

/** Whose work, in which course, and the answer. What was written is never in the record. */
export type HandInReviewed = { courseId: string; decision: (typeof HAND_IN_DECISIONS)[number] };

export const handInReviewed = ({ courseId, decision }: HandInReviewed): HandInReviewed => ({
  courseId: id(courseId),
  decision: oneOf(HAND_IN_DECISIONS, decision, 'an answer to a hand-in'),
});
