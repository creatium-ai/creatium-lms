import { z } from 'zod';
import { PeerReviewContent, PeerReviewInput } from './peer-review.js';
import { WorkText } from './plain-text.js';

/** What a learner can hand in, in the order the ways are always written. */
export const HAND_IN_WAYS = ['text', 'link'] as const;
export const HandInWay = z.enum(HAND_IN_WAYS);
export type HandInWay = z.infer<typeof HandInWay>;

/** Work a learner hands in, and a trainer or other learners review. Only an item can be one. */
export const AssignmentInput = z
  .strictObject({
    kind: z.literal('assignment'),
    instructions: WorkText,
    /** Each way once, whatever the order they are sent in. */
    accepts: z
      .array(HandInWay)
      .min(1, 'Choose what learners hand in')
      .transform((ways) => HAND_IN_WAYS.filter((way) => ways.includes(way))),
    /** Files can come beside them. Left out, an assignment that is there stays as it is. */
    files: z.boolean().optional(),
    /** Left out, a trainer reviews. */
    peerReview: PeerReviewInput.optional(),
  })
  .refine(({ files, peerReview }) => !files || !peerReview, {
    path: ['files'],
    message: 'Other learners get no files, so turn files off',
  });

export const AssignmentContent = z.object({
  kind: z.literal('assignment'),
  instructions: z.string(),
  accepts: z.array(HandInWay),
  /** Learners can add files. Left out where they can't. */
  files: z.boolean().optional(),
  /** Left out where a trainer reviews. */
  peerReview: PeerReviewContent.optional(),
});
export type AssignmentContent = z.infer<typeof AssignmentContent>;
