import { z } from 'zod';
import { ContentUrl } from './content.js';
import { Title } from './course.js';
import { SeenText, WorkText } from './plain-text.js';

export const MAX_REVIEW_POINTS = 8;
const ReviewerCount = z.int().min(1).max(3);

export const PeerReviewTask = z.strictObject({
  title: Title,
  instructions: WorkText,
  dueAt: z.iso.datetime(),
  format: z.enum(['text', 'file', 'link']),
  checklist: z.array(Title).min(1).max(MAX_REVIEW_POINTS),
  reviewers: ReviewerCount,
  hideReviewerNames: z.boolean(),
});
export type PeerReviewTask = z.infer<typeof PeerReviewTask>;

export const TextHandIn = z.strictObject({ format: z.literal('text'), text: SeenText });
export const LinkHandIn = z.strictObject({ format: z.literal('link'), url: ContentUrl });

/** A file reference must belong to this person and task before it can be accepted. */
export const HandInBody = z.discriminatedUnion('format', [
  TextHandIn,
  z.strictObject({ format: z.literal('file'), fileId: z.guid() }),
  LinkHandIn,
]);
export type HandInBody = z.infer<typeof HandInBody>;

export const PeerFeedbackBody = z.strictObject({
  answers: z.array(z.boolean()).min(1).max(MAX_REVIEW_POINTS),
  comment: WorkText,
});
export type PeerFeedbackBody = z.infer<typeof PeerFeedbackBody>;

/** The task version assigned to the reviewer determines the order of the answers. */
export function feedbackFor(task: PeerReviewTask) {
  return PeerFeedbackBody.refine(
    ({ answers }) => answers.length === task.checklist.length,
    'Answer each point on the checklist.',
  );
}

/** Only the trainer can replace an overdue reviewer or make a final decision. */
export const TrainerReviewBody = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('accept') }),
  z.strictObject({ action: z.literal('revise'), comment: WorkText }),
  z.strictObject({ action: z.literal('reassign'), reviewId: z.guid(), replacementId: z.guid() }),
]);
export type TrainerReviewBody = z.infer<typeof TrainerReviewBody>;

/** Build the learner view from an allowlist. Never pass a raw assignment to the browser. */
export function feedbackForLearner(
  task: PeerReviewTask,
  reviewerName: string,
  feedback: PeerFeedbackBody | null,
) {
  return {
    reviewerName: task.hideReviewerNames ? null : reviewerName,
    feedback: feedback === null ? null : { answers: feedback.answers, comment: feedback.comment },
  };
}
