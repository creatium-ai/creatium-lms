import { z } from 'zod';
import { NO_CONTROL, oneLine } from './course.js';

/** The longest reason, in characters. */
export const MAX_MARK_REASON = 200;

const Reason = z.string().trim().min(1).max(MAX_MARK_REASON).refine(oneLine, NO_CONTROL);
// As for a due date: a year typed too short is a mistake, not a day long ago.
const FIRST_DAY = '2000-01-01';
const Day = z.iso
  .date()
  .refine((day) => day >= FIRST_DAY, `The day has to be ${FIRST_DAY} or later`);

/** Says that one person has completed a course, by hand. The day is not later than today. */
export const MarkCompleteBody = z.strictObject({ day: Day, reason: Reason });
export type MarkCompleteBody = z.infer<typeof MarkCompleteBody>;

/** For the learner: the day of the mark while it stands, to show instead of `completedAt`. */
export const CompletedDay = z.iso.date().optional();

/** Who marked a course as completed by hand, and why. Never in an answer to the learner. */
export const CompletionMark = z.object({
  /** Null when that person has no name, or is no longer there. */
  byName: z.string().nullable(),
  reason: z.string(),
  /** The day they chose. Show it instead of the date of `completedAt`, which can be another one. */
  day: z.iso.date(),
});
export type CompletionMark = z.infer<typeof CompletionMark>;
