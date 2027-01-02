import { z } from 'zod';
import { REASON_WITH_YES, reasonOnlyToDecline, RequestReason } from './join.js';

/** Whether a request for a course goes to the direct manager of the person who asks. */
export const CourseRequestSettings = z.strictObject({ managersAnswer: z.boolean() });
export type CourseRequestSettings = z.infer<typeof CourseRequestSettings>;

/** Somebody who reports to the caller asked for a course. */
export const TeamRequest = z.object({
  id: z.guid(),
  name: z.string().nullable(),
  email: z.string(),
  /** What the course is called. */
  course: z.string(),
  since: z.iso.datetime(),
});
export type TeamRequest = z.infer<typeof TeamRequest>;

/** `requests` has the first hundred, the longest waiting first. */
export const TeamRequests = z.object({
  total: z.int().nonnegative(),
  requests: z.array(TeamRequest),
});
export type TeamRequests = z.infer<typeof TeamRequests>;

export const TeamRequestParams = z.object({ requestId: z.guid() });
export type TeamRequestParams = z.infer<typeof TeamRequestParams>;

/** `reason`: for the person who asked, when they are declined. */
export const AnswerTeamRequestBody = z
  .strictObject({ approve: z.boolean(), reason: RequestReason.optional() })
  .refine(reasonOnlyToDecline, REASON_WITH_YES);
export type AnswerTeamRequestBody = z.infer<typeof AnswerTeamRequestBody>;

/** `waitlisted`: approved while every place was taken. */
export const TeamRequestAnswered = z.object({
  status: z.enum(['enrolled', 'waitlisted', 'declined']),
});
export type TeamRequestAnswered = z.infer<typeof TeamRequestAnswered>;
