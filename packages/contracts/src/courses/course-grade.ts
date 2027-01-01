import { z } from 'zod';
import { type GradeCategory, GradeRules, GradeWeight, isAtLeast } from './grade-rules.js';
import { MAX_COURSE_ITEMS } from './modules.js';

/** What a lesson counts until its author says otherwise, so all lessons count the same. */
export const DEFAULT_GRADE_WEIGHT = 1;

/** Without `categoryId` it is in none, and once a course has categories it then does not count. */
const LessonWeight = z.strictObject({
  itemId: z.guid().toLowerCase(),
  weight: GradeWeight,
  categoryId: z.guid().toLowerCase().optional(),
});
const Weights = z
  .array(LessonWeight)
  .max(MAX_COURSE_ITEMS)
  .refine(
    (rows) => new Set(rows.map(({ itemId }) => itemId)).size === rows.length,
    'Choose each lesson only once.',
  );
export type LessonWeight = z.infer<typeof LessonWeight>;

const Enabled = z
  .strictObject({ enabled: z.literal(true), weights: Weights, ...GradeRules.shape })
  .refine(
    ({ weights, categories = [] }) => {
      const known = new Set(categories.map(({ id }) => id));
      return weights.every(({ categoryId }) => categoryId === undefined || known.has(categoryId));
    },
    { path: ['weights'], error: 'Put each lesson in a category of this course.' },
  );

/** Absence of a saved policy is the same as switching grades off. */
export const CourseGradeSettings = z.union([
  z.strictObject({ enabled: z.literal(false) }),
  Enabled,
]);
export type CourseGradeSettings = z.infer<typeof CourseGradeSettings>;

const somethingCounts = (settings: CourseGradeSettings): boolean =>
  !settings.enabled ||
  gradeShares(settings.weights, settings.categories).some((share) => share > 0);

/** An edit must identify the settings the author saw. */
export const ChangeCourseGrades = z.strictObject({
  was: CourseGradeSettings,
  settings: CourseGradeSettings.refine(somethingCounts, {
    path: ['weights'],
    error: 'Give at least one lesson a weight above 0.',
  }),
});
export type ChangeCourseGrades = z.infer<typeof ChangeCourseGrades>;

/** The grade in one category. Null while no lesson that counts in it has a score. */
export const CategoryGrade = z.object({
  id: z.guid(),
  score: z.number().nullable(),
  /** False while a lesson that counts in it has no score. */
  final: z.boolean(),
  /** No score will come: every lesson that counts in it was marked as completed by hand. */
  marked: z.literal(true).optional(),
});
export type CategoryGrade = z.infer<typeof CategoryGrade>;
const CategoryGrades = z.array(CategoryGrade).optional();

/**
 * `soFar` is the grade of the scores that are in. Null until there is one. `marked`: no grade will
 * come, as every lesson that counts was marked as completed by hand and none has a score.
 */
export const CourseGradeResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('off') }),
  z.object({
    status: z.literal('pending'),
    missing: z.array(z.guid()),
    soFar: z.number().nullable(),
    categories: CategoryGrades,
  }),
  z.object({ status: z.literal('graded'), score: z.number(), categories: CategoryGrades }),
  z.object({ status: z.literal('marked'), categories: CategoryGrades }),
]);
export type CourseGradeResult = z.infer<typeof CourseGradeResult>;

const WHOLE = 100;
type Scores = ReadonlyMap<string, number | null>;

function hasScore(score: number | null | undefined): score is number {
  return typeof score === 'number' && Number.isFinite(score);
}

/** Remove floating-point noise at pass marks without rounding individual lessons. */
const averageOf = (total: number, weight: number): number =>
  Math.round(total * (WHOLE / weight) * 1e8) / 1e10;

interface Part {
  weight: number;
  score: number | null | undefined;
}

/**
 * SCORM can report negative results and LTI can award extra credit. Bound each contribution.
 * What has no score is left out of the average, never counted as 0.
 */
function averageIn(parts: readonly Part[]): number | null {
  let total = 0;
  let scored = 0;
  for (const { weight, score } of parts) {
    if (hasScore(score)) {
      total += Math.min(1, Math.max(0, score)) * weight;
      scored += weight;
    }
  }
  return scored === 0 ? null : averageOf(total, scored);
}

/** `missing`: what a score is waited for. That is no lesson somebody marked as completed by hand. */
function gradeIn(lessons: readonly LessonWeight[], scores: Scores, marked: ReadonlySet<string>) {
  const counted = lessons.filter(({ weight }) => weight > 0);
  const score = averageIn(
    counted.map(({ itemId, weight }) => ({ weight, score: scores.get(itemId) })),
  );
  const missing = counted
    .map(({ itemId }) => itemId)
    .filter((id) => !hasScore(scores.get(id)) && !marked.has(id));
  return { score, missing, isMarked: counted.length > 0 && score === null && missing.length === 0 };
}

/** The lessons that count together: those of each category, or all of them in a course without. */
function groupsOf<T extends { categoryId?: string }>(
  lessons: readonly T[],
  categories: readonly GradeCategory[] = [],
): { id?: string; weight: number; lessons: readonly T[] }[] {
  return categories.length === 0
    ? [{ weight: 1, lessons }]
    : categories.map(({ id, weight }) => ({
        id,
        weight,
        lessons: lessons.filter(({ categoryId }) => categoryId === id),
      }));
}

type Group = ReturnType<typeof groupsOf>[number] & ReturnType<typeof gradeIn>;

/** What is said of each category. Nothing in a course without any. */
function totalsOf(groups: readonly Group[]): { categories?: CategoryGrade[] } {
  const categories = groups.flatMap(({ id, score, missing, isMarked }) =>
    id === undefined
      ? []
      : {
          ...{ id, score, final: score !== null && missing.length === 0 },
          ...(isMarked && { marked: true as const }),
        },
  );
  return categories.length > 0 ? { categories } : {};
}

/**
 * The grade of one person: the average of the lessons, or of the averages of the categories. A lesson
 * in `marked`, which somebody marked as completed by hand, is not waited for.
 */
export function courseGrade(
  settings: CourseGradeSettings | null,
  scores: Scores,
  marked: ReadonlySet<string> = new Set(),
): CourseGradeResult {
  if (!settings?.enabled) {
    return { status: 'off' };
  }
  const groups = groupsOf(settings.weights, settings.categories).map((group) => ({
    ...group,
    ...gradeIn(group.lessons, scores, marked),
  }));
  const counted = groups.filter(({ weight }) => weight > 0);
  const missing = counted.flatMap((group) => group.missing);
  const average = averageIn(counted);
  const totals = totalsOf(groups);
  if (missing.length === 0 && average !== null) {
    return { status: 'graded', score: average, ...totals };
  }
  return missing.length === 0 && counted.some(({ isMarked }) => isMarked)
    ? { status: 'marked', ...totals }
    : { status: 'pending', missing, soFar: average, ...totals };
}

/**
 * Whether a grade completes a course whose lessons are done. It has to be final: with a score to
 * come it can still change. A course in which nothing counts has no grade to wait for, and neither has
 * a person whose every lesson that counts was marked as completed by hand.
 */
export function completesCourse(settings: CourseGradeSettings, grade: CourseGradeResult): boolean {
  if (!settings.enabled || settings.passPercent === undefined) {
    return true;
  }
  return grade.status === 'graded'
    ? isAtLeast(grade.score, settings.passPercent)
    : grade.status === 'marked' || !somethingCounts(settings);
}

interface Weighed {
  weight: number;
  categoryId?: string;
}

/** The share of the grade each lesson has, from 0 to 1, in the order given. */
export function gradeShares(
  lessons: readonly Weighed[],
  categories?: readonly GradeCategory[],
): number[] {
  const groups = groupsOf(lessons, categories)
    .map((group) => ({ ...group, all: group.lessons.reduce((sum, { weight }) => sum + weight, 0) }))
    .filter(({ weight, all }) => weight > 0 && all > 0);
  const whole = groups.reduce((sum, { weight }) => sum + weight, 0);
  return lessons.map((lesson) => {
    const group = groups.find((one) => one.id === undefined || one.id === lesson.categoryId);
    return group ? (group.weight / whole) * (lesson.weight / group.all) : 0;
  });
}
