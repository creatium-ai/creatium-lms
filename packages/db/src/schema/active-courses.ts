import { foreignKey, index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * The course a person picked as the active one. A person has a row in `users` for each
 * organisation, so this is one choice for each organisation they learn in. The row can stay when
 * the course no longer counts: a read decides that.
 */
export const activeCourses = pgTable(
  'active_courses',
  {
    userId: uuid('user_id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'active_courses_user_organisation_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'active_courses_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    // Deleting a course looks for it here.
    index('active_courses_course').on(t.courseId),
  ],
);
