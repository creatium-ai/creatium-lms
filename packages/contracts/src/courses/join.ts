import { z } from 'zod';

/** Anything more is no limit. */
export const MOST_PLACES = 100_000;
export const MAX_REQUEST_REASON = 160;
/** As many as the list of them shows. */
export const MAX_REQUESTS_ANSWERED = 100;

/** `places`: how many people can have the course at a time. Null: no limit. */
export const JoinRules = z.strictObject({
  askFirst: z.boolean(),
  places: z.int().min(1).max(MOST_PLACES).nullable(),
});
export type JoinRules = z.infer<typeof JoinRules>;

/** `was`: what the change was made from, so a newer one is not written over. */
export const JoinRulesEdit = JoinRules.extend({ was: JoinRules });
export type JoinRulesEdit = z.infer<typeof JoinRulesEdit>;

/** `taken`: how many people have the course. `offered`: whether people see it to join. */
export const JoinRulesNow = JoinRules.extend({
  offered: z.boolean(),
  taken: z.int().nonnegative(),
});
export type JoinRulesNow = z.infer<typeof JoinRulesNow>;

export const CourseRequest = z.strictObject({
  id: z.guid(),
  userId: z.guid(),
  name: z.string().nullable(),
  email: z.string(),
  since: z.iso.datetime(),
  /** The direct manager who was asked to answer. Left out when that is nobody. */
  manager: z.string().optional(),
});
export type CourseRequest = z.infer<typeof CourseRequest>;

/** `people` has the first hundred, the longest waiting first. */
const RequestList = z.strictObject({
  total: z.int().nonnegative(),
  people: z.array(CourseRequest),
});

export const CourseRequests = JoinRulesNow.extend({ requests: RequestList, waitlist: RequestList });
export type CourseRequests = z.infer<typeof CourseRequests>;

/** In the admin's own words, for whoever is declined. */
export const RequestReason = z
  .string()
  .trim()
  .max(MAX_REQUEST_REASON)
  .refine((value) => !value.includes('\u0000'));
/** For a body with `approve` and `reason`. */
export const reasonOnlyToDecline = ({ approve, reason }: { approve: boolean; reason?: string }) =>
  !(approve && reason);
export const REASON_WITH_YES = {
  path: ['reason'],
  message: 'A reason goes with declining only',
};

/** `reason`: for the people who asked, when they are declined. */
export const AnswerRequestsBody = z
  .strictObject({
    ids: z.array(z.guid()).min(1).max(MAX_REQUESTS_ANSWERED),
    from: z.enum(['requests', 'waitlist']),
    approve: z.boolean(),
    reason: RequestReason.optional(),
  })
  .refine(reasonOnlyToDecline, REASON_WITH_YES);
export type AnswerRequestsBody = z.infer<typeof AnswerRequestsBody>;

/** `gone`: answered by somebody else, taken back, or over. Nothing was done about those. */
export const RequestsAnswered = z.strictObject({
  enrolled: z.int().nonnegative(),
  waitlisted: z.int().nonnegative(),
  declined: z.int().nonnegative(),
  gone: z.int().nonnegative(),
});
export type RequestsAnswered = z.infer<typeof RequestsAnswered>;
