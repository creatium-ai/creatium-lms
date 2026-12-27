import { z } from 'zod';

export const CourseEmailsBody = z.strictObject({
  /** Whether learners get an email about a new course. */
  enabled: z.boolean(),
});
export type CourseEmailsBody = z.infer<typeof CourseEmailsBody>;

/** The emails a company sends its learners about new courses. Off until an admin turns them on. */
export const CourseEmails = z.object({
  ...CourseEmailsBody.shape,
  /** Why none can go out: no mail server, or the install does not know its own web address. */
  problem: z.enum(['no_email', 'no_web_address']).nullable(),
  /** How many people an email of the last week did not go out to, or not yet after a first try. */
  notSent: z.int().nonnegative(),
  /** How many people an email of the last week may not have reached. It is not sent again. */
  unsure: z.int().nonnegative(),
});
export type CourseEmails = z.infer<typeof CourseEmails>;
