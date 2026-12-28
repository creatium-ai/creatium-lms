import { z } from 'zod';

/**
 * The course CSV when nobody chose, in file order. Scripts of others read these files by the place of
 * a column: a new one goes at the end.
 */
export const DEFAULT_LEARNER_FIELDS = [
  'name',
  'team',
  'status',
  'enrolledAt',
  'dueAt',
  'overdue',
  'completedAt',
  'score',
  'completedByHand',
] as const;

export const LearnerFileField = z.enum([
  ...DEFAULT_LEARNER_FIELDS,
  'timeSpentSeconds',
  'lastActivityAt',
]);
export type LearnerFileField = z.infer<typeof LearnerFileField>;

/** The chooser uses the same words as the CSV header. */
export const LEARNER_FIELD_LABELS: Record<LearnerFileField, string> = {
  name: 'Name',
  team: 'Team',
  status: 'Status',
  enrolledAt: 'Enrolled (UTC)',
  dueAt: 'Due (UTC)',
  overdue: 'Late',
  completedAt: 'Finished (UTC)',
  score: 'Score',
  completedByHand: 'Completed by hand',
  timeSpentSeconds: 'Time spent (seconds)',
  lastActivityAt: 'Last activity (UTC)',
};

export const LearnerFileFields = z
  .string()
  .max(LearnerFileField.options.join(',').length)
  .transform((value) => value.split(','))
  .pipe(z.array(LearnerFileField).min(1).max(LearnerFileField.options.length))
  .refine((fields) => new Set(fields).size === fields.length, 'Choose each column once');
