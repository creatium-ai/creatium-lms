import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';

/**
 * News that an author writes for the people in a course, as plain text. One that was also sent has
 * a row in `notifications` with the same id: that is how it can only be sent once.
 */
export const courseAnnouncements = pgTable(
  'course_announcements',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    title: text('title').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'course_announcements_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_announcements_list').on(t.organisationId, t.courseId, t.createdAt, t.id),
    check('course_announcements_title', sql`char_length(${t.title}) between 1 and 80`),
    check('course_announcements_text', sql`char_length(${t.text}) between 1 and 2000`),
  ],
);
