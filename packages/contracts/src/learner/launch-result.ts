import { z } from 'zod';
import { AttemptProgress } from '../courses/attempt.js';

export const LaunchParams = z.object({ launchId: z.guid() });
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

/**
 * What is stored for the launch: the score the far end's server signed, or else the one a browser
 * reported. That one is practice and never a grade, so only the learner's own page is told it.
 */
export const LaunchResultResponse = z.object({
  attempt: AttemptProgress,
  score: Scaled.nullable(),
  recordedAt: z.iso.datetime(),
});
export type LaunchResultResponse = z.infer<typeof LaunchResultResponse>;

export const SignedResultParams = z.object({ attemptId: z.guid(), launchId: z.guid() });
export type SignedResultParams = z.infer<typeof SignedResultParams>;

const MAX_RESULT_LENGTH = 8192;

/** Sent by the server of a coach, roleplay or assessment to the packet's `resultUrl`. */
export const SignedResultBody = z.strictObject({
  /** A compact JWS of `typ` `lms-result+jwt`. See docs/architecture/signed-results.md. */
  result: z.string().min(1).max(MAX_RESULT_LENGTH),
});
export type SignedResultBody = z.infer<typeof SignedResultBody>;

export const SignedResultResponse = z.object({ recorded: z.literal(true) });
export type SignedResultResponse = z.infer<typeof SignedResultResponse>;

/** The claims of a signed result that are its own; the others are the registered ones. */
export const SignedResultClaims = z.object({
  /** The packet's `tgt`: the id of the coach, roleplay or assessment that ran. */
  tgt: z.string().min(1),
  /** Left out, or null, when the session is over and gave no score. */
  score: Scaled.nullish(),
});
export type SignedResultClaims = z.infer<typeof SignedResultClaims>;
