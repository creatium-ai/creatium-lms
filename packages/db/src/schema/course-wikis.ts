import { foreignKey, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { lessonPages } from './lesson-pages.js';

/**
 * The one page that the authors of a course write together. Its words, and every version of them,
 * are kept as those of a lesson's page are. No item names it, so writing on it is never a change
 * to what people have to do.
 */
export const courseWikis = pgTable(
  'course_wikis',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    pageId: uuid('page_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'course_wikis_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    // It is kept while a course names it, like the page of a lesson.
    foreignKey({
      name: 'course_wikis_page_fk',
      columns: [t.pageId, t.organisationId],
      foreignColumns: [lessonPages.id, lessonPages.organisationId],
    }),
    unique('course_wikis_page_unique').on(t.pageId),
  ],
);
