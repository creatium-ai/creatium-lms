import { z } from 'zod';
import { AttemptProgress } from './attempt.js';
import { LessonMark } from './lesson-mark.js';
import { MAX_COURSE_ITEMS } from './modules.js';

const Lesson = z.object({
  id: z.guid(),
  title: z.string(),
  /** Null until the learner opens this lesson. */
  attempt: AttemptProgress.pick({
    startedAt: true,
    lastActivityAt: true,
    completedAt: true,
  }).nullable(),
  /** Null, or missing from an older API, when nobody marked it as completed by hand. */
  mark: LessonMark.nullable().optional(),
  /**
   * All of this is from before they renewed their certificate. The lesson is to do again: it can be
   * marked, and that mark can no longer be undone.
   */
  earlier: z.literal(true).optional(),
});

export const LessonHistory = z.object({ items: z.array(Lesson).max(MAX_COURSE_ITEMS) });
export type LessonHistory = z.infer<typeof LessonHistory>;
