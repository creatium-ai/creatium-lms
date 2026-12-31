import { z } from 'zod';
import { EnrolmentParams } from './enrolment.js';
import { MarkReason } from './completion-mark.js';

/** One lesson of a course made of modules, for one person. */
export const LessonMarkParams = EnrolmentParams.extend({ itemId: z.guid() });

/** Says that one person has completed one lesson, by hand. */
export const MarkLessonBody = z.strictObject({ reason: MarkReason });
export type MarkLessonBody = z.infer<typeof MarkLessonBody>;

/** Undoes a lesson marked by hand. `markId` is the mark the sender saw, so a newer one stays. */
export const UndoLessonBody = z.strictObject({ markId: z.guid() });
export type UndoLessonBody = z.infer<typeof UndoLessonBody>;

/** Who marked a lesson as completed by hand, when and why. Never in an answer to the learner. */
export const LessonMark = z.object({
  id: z.guid(),
  /** Null when that person has no name, or is no longer there. */
  byName: z.string().nullable(),
  reason: z.string(),
  markedAt: z.iso.datetime(),
});
export type LessonMark = z.infer<typeof LessonMark>;

/** How the lesson and its course stand now. A course that was completed stays completed. */
export const LessonStanding = z.object({
  completed: z.boolean(),
  courseCompletedAt: z.iso.datetime().nullable(),
});
export type LessonStanding = z.infer<typeof LessonStanding>;
