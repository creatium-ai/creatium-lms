import { z } from 'zod';
import { CourseEmails } from './course-emails.js';

/** The furthest day from a due date, and how many reminders before it, and after it. */
export const REMINDER_LIMITS = { day: 60, reminders: 3 } as const;

const days = z
  .array(z.int().min(1).max(REMINDER_LIMITS.day))
  .max(REMINDER_LIMITS.reminders)
  .refine((all) => new Set(all).size === all.length, 'Each day once');

const settings = z.strictObject({
  /** Whether learners get an email before and after the due date of a course. */
  enabled: z.boolean(),
  /** Whether to also email managers about overdue courses while reminders are on. */
  managers: z.boolean(),
  /** Whether to also email managers who finished a course last week, while reminders are on. */
  completions: z.boolean(),
  /** So many days before the due date. */
  daysBefore: days,
  /** So many days after it. */
  daysAfter: days,
});

export type ReminderSettings = z.infer<typeof settings>;

export const RemindersBody = z
  .strictObject({
    ...settings.shape,
    /** What the caller saw. When it is no longer so, nothing is saved. */
    was: settings.optional(),
  })
  .refine(({ daysBefore, daysAfter }) => daysBefore.length + daysAfter.length > 0, {
    path: ['daysBefore'],
    message: 'At least one day, before or after',
  });
export type RemindersBody = z.infer<typeof RemindersBody>;

/** The reminders a company sends learners and managers. Off until an admin turns them on. */
export const Reminders = z.object({
  ...settings.shape,
  ...CourseEmails.pick({ problem: true, notSent: true, unsure: true }).shape,
});
export type Reminders = z.infer<typeof Reminders>;
