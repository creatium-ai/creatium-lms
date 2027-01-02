import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { courseItems } from './course-modules.js';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * What a person wrote for themselves while learning. Nobody else may read it: no report, list,
 * assistant, log line or audit record has any of it. It stays when they are taken off the course.
 */
export const learnerNotes = pgTable(
  'learner_notes',
  {
    /** The page that wrote it picks it, so a note that is sent twice is there once. */
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    /** Null once the course is gone for good. */
    courseId: uuid('course_id'),
    /** Null for a course that was never divided into lessons, or once the lesson is gone for good. */
    itemId: uuid('item_id'),
    text: text('text').notNull(),
    /** The moment of the video it is about. */
    atSeconds: integer('at_seconds'),
    /** One more at every change, so a change made on an older text is noticed. */
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'learner_notes_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    // The migration sets only the first column of these two to null: the organisation stays.
    foreignKey({
      name: 'learner_notes_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('set null'),
    foreignKey({
      name: 'learner_notes_item_organisation_fk',
      columns: [t.itemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }).onDelete('set null'),
    index('learner_notes_mine').on(t.organisationId, t.userId, t.courseId),
    // For the two keys above: without them a deleted course or lesson reads every note.
    index('learner_notes_course').on(t.courseId),
    index('learner_notes_item').on(t.itemId),
    check('learner_notes_text_length', sql`char_length(${t.text}) between 1 and 2000`),
    check('learner_notes_at_seconds', sql`${t.atSeconds} between 0 and 359999`),
    check('learner_notes_version', sql`${t.version} >= 1`),
  ],
);
