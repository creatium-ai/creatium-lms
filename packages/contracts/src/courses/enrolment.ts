import { z } from 'zod';
import { OwnDueDate } from '../due-date.js';

const Timestamp = z.iso.datetime();

export const EnrolmentParams = z.object({ courseId: z.guid(), userId: z.guid() });
export type EnrolmentParams = z.infer<typeof EnrolmentParams>;

/** Without `due`, a person who is enrolled by hand already keeps the due date they have. */
export const EnrolBody = z.strictObject({ due: OwnDueDate.optional() });
export type EnrolBody = z.infer<typeof EnrolBody>;

/** Another due date, or none, for one person enrolled by hand. */
export const ChangeEnrolmentBody = z.strictObject({ due: OwnDueDate });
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
});
export type Enrolment = z.infer<typeof Enrolment>;

/**
 * What enrolling answers. `changed` is false when they were enrolled by hand already and nothing
 * about that changed. An older server leaves it out.
 */
export const EnrolledByHand = Enrolment.extend({ changed: z.boolean().optional() });
export type EnrolledByHand = z.infer<typeof EnrolledByHand>;
