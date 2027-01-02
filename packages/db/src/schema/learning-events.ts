import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

export const LEARNING_EVENT_KINDS = [
  'started',
  'continued',
  'lesson_completed',
  'course_completed',
] as const;
export type LearningEventKind = (typeof LEARNING_EVENT_KINDS)[number];

/**
 * What people did in their courses, one row for each step: ids and a time, never what they wrote or
 * answered. `continued` is kept once a day for each lesson, which bounds how many rows one person
 * can make. Nothing deletes a row except the company or the person going.
 *
 * `course_id` and `item_id` have no key on purpose. Writing a key waits for whoever edits the
 * course, and an editor waits for the attempt that this row is written with: a deadlock. They
 * cannot go stale: a course or a lesson that somebody started is never deleted.
 */
export const learningEvents = pgTable(
  'learning_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    courseId: uuid('course_id').notNull(),
    /** The lesson. Empty for a course without lessons, and when the whole course is completed. */
    itemId: uuid('item_id'),
    kind: text('kind', { enum: LEARNING_EVENT_KINDS }).notNull(),
    happenedAt: timestamp('happened_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'learning_events_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    // One for each way the log is narrowed, each in the order its pages are read.
    index('learning_events_org_time').on(t.organisationId, t.happenedAt, t.id),
    index('learning_events_user_time').on(t.userId, t.happenedAt, t.id),
    index('learning_events_course_time').on(t.courseId, t.happenedAt, t.id),
    check(
      'learning_events_kind_known',
      sql`${t.kind} in ('started', 'continued', 'lesson_completed', 'course_completed')`,
    ),
  ],
);
