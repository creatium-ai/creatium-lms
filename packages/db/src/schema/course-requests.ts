import { foreignKey, index, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Who asked for a course and has no answer yet, or waits for a place in it. The row goes with the
 * answer. Triggers of the database take it away when the person gets the course or is deactivated,
 * and when the course is unpublished, deleted or not offered any more.
 */
export const courseRequests = pgTable(
  'course_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    /** Since when they are on the waitlist. Null while somebody has to say yes first. */
    waitingSince: at('waiting_since'),
    /** The direct manager who was told of it. Only compared with the one of now, so no reference. */
    toldManagerId: uuid('told_manager_id'),
  },
  (t) => [
    uniqueIndex('course_requests_course_user').on(t.courseId, t.userId),
    index('course_requests_user').on(t.userId),
    index('course_requests_company').on(t.organisationId),
    foreignKey({
      name: 'course_requests_user_company_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'course_requests_course_company_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
  ],
);
