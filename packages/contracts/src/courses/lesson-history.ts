import { z } from 'zod';
import { AttemptProgress } from './attempt.js';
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
});

export const LessonHistory = z.object({ items: z.array(Lesson).max(MAX_COURSE_ITEMS) });
export type LessonHistory = z.infer<typeof LessonHistory>;
