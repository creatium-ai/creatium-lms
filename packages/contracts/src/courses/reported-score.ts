import { z } from 'zod';

/** What content reported about how well someone did. A course that reports nothing has none. */
export const ReportedScore = z.object({
  /** Null for a course that is not made of modules. */
  item: z.object({ id: z.guid(), title: z.string() }).nullable(),
  /** 1 is 100%. SCORM 2004 allows less than 0, and an LTI tool more than 1 for extra credit. */
  scaled: z.number().nullable(),
  /** The points as the content gave them. Without `scaled` nobody knows out of how many. */
  raw: z.number().nullable(),
  /** Null when the content does not say, which is always so for an LTI tool. */
  verdict: z.enum(['passed', 'failed']).nullable(),
  /** False while the score may still change on its own: not finished, or not fully graded. */
  final: z.boolean(),
  /** A trainer set it by hand, in the place of what the content reported. Left out otherwise. */
  corrected: z.literal(true).optional(),
});
export type ReportedScore = z.infer<typeof ReportedScore>;

const WHOLE = 100;
/** Digits a fraction is good for: 0.29 * 100 is 28.999999999999996. */
const SURE_DIGITS = 12;

/** The percent a score is said as. Rounded down, so 100 is only said of all of it. */
export const scorePercent = (scaled: number): number =>
  Math.floor(Number((scaled * WHOLE).toPrecision(SURE_DIGITS)));
