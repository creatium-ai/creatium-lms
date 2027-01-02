import { z } from 'zod';
import { AUDIT_LIMITS, AuditTime, endsAfterStart } from './audit.js';

/** What a person did. `@open-lms/db` keeps the same list for its writer; a test checks both. */
export const LEARNING_LOG_KINDS = [
  'started',
  'continued',
  'lesson_completed',
  'course_completed',
] as const;
export const LearningLogKind = z.enum(LEARNING_LOG_KINDS);
export type LearningLogKind = z.infer<typeof LearningLogKind>;

const Id = z.guid().toLowerCase();

export const LearningLogQuery = z
  .strictObject({
    personId: Id.optional(),
    courseId: Id.optional(),
    kind: LearningLogKind.optional(),
    from: AuditTime.optional(),
    to: AuditTime.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(AUDIT_LIMITS.pageSize)
      .default(AUDIT_LIMITS.defaultPageSize),
    cursor: z.string().min(1).max(AUDIT_LIMITS.cursor).optional(),
  })
  .superRefine(endsAfterStart);
export type LearningLogQuery = z.infer<typeof LearningLogQuery>;

const Titled = z.object({ id: z.guid(), title: z.string() });

/** One step of a person in a course: who, where, what and when. Never what they wrote. */
export const LearningLogEvent = z.object({
  id: z.guid(),
  /** UTC, to the microsecond. */
  at: z.string(),
  kind: LearningLogKind,
  /** The email only for someone without a name, as in the other reports. */
  person: z.object({
    id: z.guid(),
    displayName: z.string().nullable(),
    email: z.string().nullable(),
  }),
  course: Titled,
  /** Null for a course without lessons, and when the whole course was completed. */
  lesson: Titled.nullable(),
});
export type LearningLogEvent = z.infer<typeof LearningLogEvent>;

export const LearningLogPage = z.object({
  items: z.array(LearningLogEvent),
  nextCursor: z.string().nullable(),
});
export type LearningLogPage = z.infer<typeof LearningLogPage>;
