import { z } from 'zod';
import { MAX_COURSE_ITEMS } from './modules.js';

const Weight = z.strictObject({
  itemId: z.guid().toLowerCase(),
  percent: z.int().min(0).max(100),
});
const Weights = z
  .array(Weight)
  .min(1)
  .max(MAX_COURSE_ITEMS)
  .refine(
    (rows) => new Set(rows.map(({ itemId }) => itemId)).size === rows.length,
    'Choose each lesson only once.',
  )
  .refine(
    (rows) => rows.reduce((total, row) => total + row.percent, 0) === 100,
    'The weights must add up to 100%.',
  );

/** Absence of a saved policy is the same as switching grades off. */
export const CourseGradeSettings = z.discriminatedUnion('enabled', [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({ enabled: z.literal(true), weights: Weights }),
]);
export type CourseGradeSettings = z.infer<typeof CourseGradeSettings>;

export type CourseGradeResult =
  | { status: 'off' }
  | { status: 'pending'; missing: string[] }
  | { status: 'graded'; score: number };

function hasScore(score: number | null | undefined): score is number {
  return typeof score === 'number' && Number.isFinite(score);
}

/** SCORM can report negative results and LTI can award extra credit. Bound each contribution. */
export function courseGrade(
  settings: CourseGradeSettings | null,
  scores: ReadonlyMap<string, number | null>,
): CourseGradeResult {
  if (!settings?.enabled) {
    return { status: 'off' };
  }
  const missing: string[] = [];
  let total = 0;
  for (const { itemId, percent } of settings.weights) {
    if (percent === 0) {
      continue;
    }
    const score = scores.get(itemId);
    if (!hasScore(score)) {
      missing.push(itemId);
    } else {
      total += Math.min(1, Math.max(0, score)) * percent;
    }
  }
  // Remove floating-point noise at pass marks without rounding individual lessons.
  return missing.length
    ? { status: 'pending', missing }
    : { status: 'graded', score: Math.round(total * 1e8) / 1e10 };
}
