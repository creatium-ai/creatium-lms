import { z } from 'zod';
import { MAX_COURSE_ITEMS } from './modules.js';

/** One row per current lesson, in course order. A single lesson has no module. */
export const LessonReport = z.object({
  items: z
    .array(
      z.object({
        id: z.guid(),
        title: z.string(),
        moduleTitle: z.string().nullable(),
        started: z.int().nonnegative(),
        finished: z.int().nonnegative(),
      }),
    )
    .max(MAX_COURSE_ITEMS),
});
export type LessonReport = z.infer<typeof LessonReport>;
