import { z } from 'zod';
import { AccessEnd, OwnDueDate } from '../due-date.js';

const Timestamp = z.iso.datetime();

export const EnrolmentParams = z.object({ courseId: z.guid(), userId: z.guid() });
export type EnrolmentParams = z.infer<typeof EnrolmentParams>;

export const ENROLMENT_REVIEW_CHANGED = 'query.review';
export const EnrolmentRemovalReview = z.string().regex(/^[a-f0-9]{64}$/);
export const RemoveEnrolmentQuery = z.object({ review: EnrolmentRemovalReview.optional() });

/**
 * When access ends; null for no end. `endsAtWas` is the end the sender saw, so that a newer one is
 * not undone unseen: the two come together, or not at all.
 */
const end = { endsAt: AccessEnd.nullable().optional(), endsAtWas: AccessEnd.nullable().optional() };

/**
 * The due date. `dueWas` is the one the sender saw, for the same reason. It may be left out, and
 * then the due date is saved over whatever is there.
 */
const dueDate = { due: OwnDueDate.optional(), dueWas: OwnDueDate.optional() };

interface EndSent {
  endsAt?: string | null;
  endsAtWas?: string | null;
}

const hasBothOfTheEnd = ({ endsAt, endsAtWas }: EndSent): boolean =>
  (endsAt === undefined) === (endsAtWas === undefined);

const BOTH_OF_THE_END = {
  path: ['endsAtWas'],
  message: 'Send endsAt and endsAtWas together, with null for no end',
};

const DUE_SEEN_ALONE = { path: ['dueWas'], message: 'Send dueWas only together with due' };

const hasDueForTheSeen = ({ due, dueWas }: { due?: OwnDueDate; dueWas?: OwnDueDate }): boolean =>
  dueWas === undefined || due !== undefined;

/** What is left out stays as it is for a person who is enrolled by hand already. */
export const EnrolBody = z
  .strictObject({ ...dueDate, ...end })
  .refine(hasBothOfTheEnd, BOTH_OF_THE_END)
  .refine(hasDueForTheSeen, DUE_SEEN_ALONE);
export type EnrolBody = z.infer<typeof EnrolBody>;

/** Another due date or end, or none, for one person. A due date is for someone enrolled by hand. */
export const ChangeEnrolmentBody = z
  .strictObject({ ...dueDate, ...end })
  .refine(hasBothOfTheEnd, BOTH_OF_THE_END)
  .refine(hasDueForTheSeen, DUE_SEEN_ALONE)
  .refine(({ due, endsAt }) => due !== undefined || endsAt !== undefined, {
    message: 'Send a due date or an end of access',
  });
export type ChangeEnrolmentBody = z.infer<typeof ChangeEnrolmentBody>;

/**
 * `removedAt` is set once the enrolment is taken away; what the person did stays recorded.
 * `byHand` is false when only enrolment rules keep it. `ownDueAt` is the due date given to this
 * person alone; a rule can give them an earlier one.
 */
export const Enrolment = z.object({
  id: z.guid(),
  courseId: z.guid(),
  userId: z.guid(),
  enrolledAt: Timestamp,
  completedAt: Timestamp.nullable(),
  removedAt: Timestamp.nullable(),
  byHand: z.boolean(),
  ownDueAt: Timestamp.nullable(),
  /** When their access ends, null for no end. An older server leaves it out. */
  endsAt: Timestamp.nullable().optional(),
});
export type Enrolment = z.infer<typeof Enrolment>;

/**
 * What enrolling answers. `changed` is false when they were enrolled by hand already and nothing
 * about that changed. An older server leaves it out.
 */
export const EnrolledByHand = Enrolment.extend({ changed: z.boolean().optional() });
export type EnrolledByHand = z.infer<typeof EnrolledByHand>;
