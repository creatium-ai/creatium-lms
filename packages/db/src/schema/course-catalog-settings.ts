import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';

export const courseCatalogSettings = pgTable(
  'course_catalog_settings',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    /** Anyone may join. An app from before there were codes reads only this. */
    enabled: boolean('enabled').notNull().default(false),
    /** Set while only people with this code may join. Never in a log. */
    joinCode: text('join_code'),
    joinCodeUntil: timestamp('join_code_until', { withTimezone: true }),
    joinCodeListed: boolean('join_code_listed').notNull().default(true),
  },
  (t) => [
    foreignKey({
      name: 'catalog_settings_course',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('catalog_enabled_in_company')
      .on(t.organisationId, t.courseId)
      .where(sql`${t.enabled}`),
    uniqueIndex('join_code_in_company')
      .on(t.organisationId, t.joinCode)
      .where(sql`${t.joinCode} is not null`),
  ],
);
