import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { courseItems } from './course-modules.js';
import { enrolments } from './courses.js';
import { users } from './people.js';

/**
 * A lesson somebody marked as completed by hand for one person. It stands beside the person's own
 * attempt and never in it: either of the two completes the lesson.
 */
export const lessonMarks = pgTable(
  'lesson_marks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id').notNull(),
    enrolmentId: uuid('enrolment_id').notNull(),
    itemId: uuid('item_id').notNull(),
    reason: text('reason').notNull(),
    /** Empty once that person is gone. */
    markedBy: uuid('marked_by').references(() => users.id, { onDelete: 'set null' }),
    markedAt: timestamp('marked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('lesson_marks_enrolment_item').on(t.enrolmentId, t.itemId),
    index('lesson_marks_item').on(t.itemId),
    index('lesson_marks_organisation').on(t.organisationId),
    index('lesson_marks_marked_by')
      .on(t.markedBy)
      .where(sql`${t.markedBy} is not null`),
    foreignKey({
      name: 'lesson_marks_enrolment_organisation_fk',
      columns: [t.enrolmentId, t.organisationId],
      foreignColumns: [enrolments.id, enrolments.organisationId],
    }).onDelete('cascade'),
    // Unlike an attempt it does not keep a lesson that nobody opened from being cleaned up.
    foreignKey({
      name: 'lesson_marks_item_organisation_fk',
      columns: [t.itemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }).onDelete('cascade'),
    check('lesson_marks_reason_length', sql`char_length(${t.reason}) between 1 and 200`),
  ],
);
