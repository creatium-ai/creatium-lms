import { z } from 'zod';
import { MAX_COURSE_ITEMS } from './modules.js';

/** What a lesson counts until its author says otherwise, so all lessons count the same. */
export const DEFAULT_GRADE_WEIGHT = 1;
export const MAX_GRADE_WEIGHT = 100;

/** How much a lesson counts next to the others. With 0 it does not count. */
export const GradeWeight = z.int().min(0).max(MAX_GRADE_WEIGHT);

const LessonWeight = z.strictObject({ itemId: z.guid().toLowerCase(), weight: GradeWeight });
const Weights = z
  .array(LessonWeight)
  .max(MAX_COURSE_ITEMS)
  .refine(
    (rows) => new Set(rows.map(({ itemId }) => itemId)).size === rows.length,
    'Choose each lesson only once.',
  );
export type LessonWeight = z.infer<typeof LessonWeight>;

/** Absence of a saved policy is the same as switching grades off. */
export const CourseGradeSettings = z.discriminatedUnion('enabled', [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({ enabled: z.literal(true), weights: Weights }),
]);
export type CourseGradeSettings = z.infer<typeof CourseGradeSettings>;

const somethingCounts = (settings: CourseGradeSettings): boolean =>
  !settings.enabled || settings.weights.some(({ weight }) => weight > 0);

/** An edit must identify the settings the author saw. */
export const ChangeCourseGrades = z.strictObject({
  was: CourseGradeSettings,
  settings: CourseGradeSettings.refine(somethingCounts, {
    path: ['weights'],
    error: 'Give at least one lesson a weight above 0.',
  }),
});
export type ChangeCourseGrades = z.infer<typeof ChangeCourseGrades>;

/** `soFar` is the grade of the scores that are in. Null until there is one. */
export const CourseGradeResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('off') }),
  z.object({
    status: z.literal('pending'),
    missing: z.array(z.guid()),
    soFar: z.number().nullable(),
  }),
  z.object({ status: z.literal('graded'), score: z.number() }),
]);
export type CourseGradeResult = z.infer<typeof CourseGradeResult>;

const WHOLE = 100;

function hasScore(score: number | null | undefined): score is number {
  return typeof score === 'number' && Number.isFinite(score);
}

/** Remove floating-point noise at pass marks without rounding individual lessons. */
const averageOf = (total: number, weight: number): number =>
  Math.round(total * (WHOLE / weight) * 1e8) / 1e10;

/**
 * SCORM can report negative results and LTI can award extra credit. Bound each contribution.
 * A lesson without a score is left out of the average, never counted as 0.
 */
export function courseGrade(
  settings: CourseGradeSettings | null,
  scores: ReadonlyMap<string, number | null>,
): CourseGradeResult {
  if (!settings?.enabled) {
    return { status: 'off' };
  }
  const missing: string[] = [];
  let total = 0;
  let scored = 0;
  for (const { itemId, weight } of settings.weights) {
    if (weight === 0) {
      continue;
    }
    const score = scores.get(itemId);
    if (!hasScore(score)) {
      missing.push(itemId);
    } else {
      total += Math.min(1, Math.max(0, score)) * weight;
      scored += weight;
    }
  }
  const average = scored === 0 ? null : averageOf(total, scored);
  return missing.length > 0 || average === null
    ? { status: 'pending', missing, soFar: average }
    : { status: 'graded', score: average };
}

/** The share of the grade each lesson has, from 0 to 1, in the order given. */
export function gradeShares(weights: readonly number[]): number[] {
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (all === 0 ? 0 : weight / all));
}
