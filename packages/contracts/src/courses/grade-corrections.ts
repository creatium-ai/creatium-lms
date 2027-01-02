import { z } from 'zod';
import { MarkReason } from './completion-mark.js';
import { EnrolmentParams } from './enrolment.js';
import { MAX_SCORE } from './hand-ins.js';
import { ReportedScore } from './reported-score.js';

/** A whole percentage, as a trainer gives for work that was handed in. */
const Score = z.int().min(0).max(MAX_SCORE);

/** One person's score in one lesson of the gradebook. */
export const LessonGradeParams = EnrolmentParams.extend({ lessonId: z.guid() });
export type LessonGradeParams = z.infer<typeof LessonGradeParams>;

/** One correction. A newer one never takes its place. */
export const GradeCorrection = z.object({
  /** 1 for the first. */
  number: z.int().min(1),
  /** Null where the last correction was taken back. */
  score: Score.nullable(),
  reason: z.string(),
  correctedAt: z.iso.datetime(),
  /** Null when that person has no name, or is no longer there. */
  byName: z.string().nullable(),
});
export type GradeCorrection = z.infer<typeof GradeCorrection>;

/**
 * Why a score cannot be corrected: the reader only audits, it is their own, the lesson was not
 * opened (again), or the work handed in for it is not accepted yet.
 */
export const NotCorrectable = z.enum(['read_only', 'own', 'not_started', 'not_accepted']);
export type NotCorrectable = z.infer<typeof NotCorrectable>;

/** A score in the gradebook as a trainer sees it. Never in an answer to the learner. */
export const LessonGrade = z.object({
  /** What the lesson itself reported. Null when that is nothing. */
  reported: ReportedScore.omit({ item: true }).nullable(),
  /** The newest first. That one counts. */
  corrections: z.array(GradeCorrection),
  /** Left out where the reader may correct it. */
  notCorrectable: NotCorrectable.optional(),
});
export type LessonGrade = z.infer<typeof LessonGrade>;

/**
 * `score` is null to take the last correction back. `seen` is how many corrections the sender saw,
 * so that a newer one is not written over unseen.
 */
export const CorrectGradeBody = z.strictObject({
  score: Score.nullable(),
  reason: MarkReason,
  seen: z.int().min(0),
});
export type CorrectGradeBody = z.infer<typeof CorrectGradeBody>;
