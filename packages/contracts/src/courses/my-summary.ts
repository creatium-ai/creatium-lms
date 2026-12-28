import { z } from 'zod';
import { MyCourseFigures } from './attempt.js';
import { CompletedDay } from './completion-mark.js';

const count = z.int().nonnegative();

/** How many months `GET /me/progress/summary` looks back over, this one included. */
export const SUMMARY_MONTHS = 6;
/** The most courses in `recent`. */
export const SUMMARY_RECENT = 4;
/** A course is due soon when it has to be done within this many days of 24 hours. */
export const SUMMARY_DUE_SOON_DAYS = 14;

/** A course the person has been in, with how far they are. */
export const MyRecentCourse = z.object({
  courseId: z.guid(),
  title: z.string(),
  state: z.enum(['in_progress', 'completed']),
  /** Share done, from 0 to 1. Always 1 once completed. */
  progress: z.number().min(0).max(1),
  /** Once completed: how many lessons were added since that the person has not done. */
  added: count.optional(),
  lastActivityAt: z.iso.datetime(),
  /** Show the marked day when the course was never opened. */
  completedDay: CompletedDay,
});
export type MyRecentCourse = z.infer<typeof MyRecentCourse>;

/** What the signed-in person's own courses add up to: the same courses as `GET /me/courses`. */
export const MyLearningSummary = z.object({
  asOf: z.iso.datetime(),
  courses: MyCourseFigures,
  /**
   * How many of `courses.completed` have something to do again: lessons were added since. An API
   * from before this number leaves it out while both are updated: then it is 0.
   */
  reopened: count.default(0),
  /**
   * Courses still to complete that are due soon. One whose date has passed is late, not due soon.
   * An API from before this number leaves it out while both are updated: then it is 0.
   */
  dueSoon: count.default(0),
  /** Recorded by videos and packages only. A link or a tool records none. */
  timeSpentSeconds: z.number().min(0),
  /** Oldest first, ending with the current UTC month unless a manual mark is in the next one. */
  months: z
    .array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), completed: count }))
    .length(SUMMARY_MONTHS),
  /** Latest visit with work left, including reopened courses and visits older than this list. */
  lastUnfinishedCourseId: z.guid().optional(),
  /** The courses the person was in last, newest first. */
  recent: z.array(MyRecentCourse).max(SUMMARY_RECENT),
});
export type MyLearningSummary = z.infer<typeof MyLearningSummary>;
