import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';

/**
 * A row means that the company emails learners about new courses. While there is one, a trigger on
 * `enrolments` adds each course that somebody gets, or gets back, to `mail_queue`.
 */
export const courseEmailSettings = pgTable('course_email_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
