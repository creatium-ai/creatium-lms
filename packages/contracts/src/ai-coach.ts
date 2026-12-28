import { z } from 'zod';
import { BrandPicture } from './brand.js';
import { ContentUrl } from './courses/content.js';
import { NO_CONTROL, oneLine } from './courses/course.js';

export const COACH_NAME_MAX = 60;

/** Where the coach opens. It is framed beside the learner's page, so https and nothing else. */
export const CoachUrl = ContentUrl.refine(
  (value) => value.startsWith('https://'),
  'Give an address that starts with https://',
);

/** What an admin sets on the organisation's coach. Null: what the install has. */
export const AiCoachBody = z.strictObject({
  /** Off takes the coach away from every learner screen. */
  isOn: z.boolean(),
  remembers: z.boolean().optional(),
  name: z.string().trim().min(1).max(COACH_NAME_MAX).refine(oneLine, NO_CONTROL).nullable(),
  url: CoachUrl.nullable(),
});
export type AiCoachBody = z.infer<typeof AiCoachBody>;

/** What the caller saw before. It is only compared, so today's rules for a name do not hold here. */
const AiCoachWas = z.strictObject({
  remembers: z.boolean().optional(),
  isOn: z.boolean(),
  name: z.string().nullable(),
  url: z.string().nullable(),
});

/** Made from what `was` there: refused (409) when it is another by now. Left out, it always counts. */
export const AiCoachChange = AiCoachBody.extend({ was: AiCoachWas.optional() });
export type AiCoachChange = z.infer<typeof AiCoachChange>;

/** The coach the organisation's learners see. One that nobody changed is on, with all else null. */
export const AiCoach = z.object({
  isOn: z.boolean(),
  remembers: z.boolean().default(true),
  name: z.string().nullable(),
  url: z.string().nullable(),
  /** `version` is new each time the picture changes. */
  picture: z.object({ version: z.uuid() }).nullable(),
});
export type AiCoach = z.infer<typeof AiCoach>;

/**
 * The picture that the page of the caller showed, by its version. The change is refused (409) when
 * someone else changed it since. Left out, it always counts.
 */
export const CoachPictureSeen = z.strictObject({
  seenPicture: z.union([z.literal('none'), z.uuid().toLowerCase()]).optional(),
});
export type CoachPictureSeen = z.infer<typeof CoachPictureSeen>;

export const AiCoachPicture = BrandPicture;
export type AiCoachPicture = z.infer<typeof AiCoachPicture>;
