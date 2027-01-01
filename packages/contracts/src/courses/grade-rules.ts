import { z } from 'zod';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';
import { NO_CONTROL, oneLine } from './course.js';

// What a course may add to its grade. Each part is left out by a course that does not use it.

export const MAX_GRADE_WEIGHT = 100;
export const MAX_GRADE_CATEGORIES = 10;
export const MAX_GRADE_LEVELS = 10;
export const MAX_GRADE_NAME = 60;
const WHOLE = 100;

/** How much a lesson counts next to the others. With 0 it does not count. */
export const GradeWeight = z.int().min(0).max(MAX_GRADE_WEIGHT);

export const GradeName = z
  .string()
  .trim()
  .min(1)
  .max(MAX_GRADE_NAME)
  .refine(oneLine, NO_CONTROL)
  .refine(canBeSeen, NOT_SEEN);

/** The least course grade, in percent, that completes the course. */
export const PassPercent = z.int().min(1).max(WHOLE);

/** Lessons that count together. Its weight is next to that of the other categories. */
export const GradeCategory = z.strictObject({
  id: z.guid().toLowerCase(),
  name: GradeName,
  weight: GradeWeight,
});
export type GradeCategory = z.infer<typeof GradeCategory>;

/** A name for the grades from this percentage up to the next level. */
export const GradeLevel = z.strictObject({ name: GradeName, from: z.int().min(0).max(WHOLE) });
export type GradeLevel = z.infer<typeof GradeLevel>;

const allDiffer = (values: readonly string[]): boolean => new Set(values).size === values.length;
const inSmall = ({ name }: { name: string }): string => name.toLowerCase();

const GradeCategories = z
  .array(GradeCategory)
  .max(MAX_GRADE_CATEGORIES)
  .refine((all) => allDiffer(all.map(({ id }) => id)), 'Name each category only once.')
  .refine((all) => allDiffer(all.map(inSmall)), 'Give each category its own name.');

/** The lowest starts at 0, so every grade has a level. */
const GradeLevels = z
  .array(GradeLevel)
  .max(MAX_GRADE_LEVELS)
  .refine((all) => allDiffer(all.map(inSmall)), 'Give each level its own name.')
  .refine(
    (all) => all.every(({ from }, at) => (at === 0 ? from === 0 : from > all[at - 1].from)),
    'Start the first level at 0, and each next one higher.',
  );

export const GradeRules = z.object({
  passPercent: PassPercent.optional(),
  categories: GradeCategories.optional(),
  levels: GradeLevels.optional(),
});
export type GradeRules = z.infer<typeof GradeRules>;

// 7 / 100 of this is a little more than 700000000, so both sides are rounded.
const SURE_DIGITS = 1e10;
const sure = (share: number): number => Math.round(share * SURE_DIGITS);
/** Whether a grade from 0 to 1 is at least this percentage. 0.7 of all is 70%. */
export const isAtLeast = (score: number, percent: number): boolean =>
  sure(score) >= sure(percent / WHOLE);

/** The name of the level a grade is in, for a course that names levels. */
export const levelOf = (levels: readonly GradeLevel[] = [], score: number): string | undefined =>
  levels.filter(({ from }) => isAtLeast(score, from)).at(-1)?.name;
