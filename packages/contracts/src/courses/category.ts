import { z } from 'zod';
import { Category } from './course.js';

const Name = Category.min(1);

/** Letter case does not tell two categories apart, so `from` is found however it is written. */
export const RenameCategoryBody = z.strictObject({
  from: Name,
  to: Name,
  /** Must be true when `to` is in use already: the two then become one. Without it that is a 409. */
  merge: z.boolean().optional(),
});
export type RenameCategoryBody = z.infer<typeof RenameCategoryBody>;

export const RenamedCategory = z.object({
  /** The name as it is now. A merge keeps the spelling that was in use. */
  category: z.string(),
  /** How many courses got it. */
  courses: z.int().min(0),
  merged: z.boolean(),
});
export type RenamedCategory = z.infer<typeof RenamedCategory>;
