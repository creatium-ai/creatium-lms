import { z } from 'zod';
import { AttemptProgress } from '../courses/attempt.js';

export const LaunchParams = z.object({ launchId: z.guid().toLowerCase() });
export type LaunchParams = z.infer<typeof LaunchParams>;

/** From 0 to 1, as in xAPI's `score.scaled`. */
const Scaled = z.number().min(0).max(1);

/** How one skill of the session went, in the words of the coach's page. The API cleans them. */
export const PracticeSkill = z.object({
  name: z.string().max(200),
  score: Scaled.nullable(),
  /** The one thing that would make it better. */
  improve: z.string().max(1000).optional(),
});
export type PracticeSkill = z.infer<typeof PracticeSkill>;
export const MAX_PRACTICE_SKILLS = 20;

/**
 * Sent by the course page once the session of a coach or roleplay is over. The score comes later
 * than the end, or never, so it may be left out and sent again under the same launch.
 * `skills` are only for the learner's next session, where coach memory is on.
 */
export const LaunchResultBody = z.strictObject({
  score: Scaled.optional(),
  skills: z.array(PracticeSkill).max(MAX_PRACTICE_SKILLS).optional(),
});
export type LaunchResultBody = z.infer<typeof LaunchResultBody>;

/** What is stored for the launch. A browser reported it, so it is practice and never a grade. */
export const LaunchResultResponse = z.object({
  attempt: AttemptProgress,
  score: Scaled.nullable(),
  recordedAt: z.iso.datetime(),
});
export type LaunchResultResponse = z.infer<typeof LaunchResultResponse>;
