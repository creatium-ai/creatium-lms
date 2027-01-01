import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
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
    /** Somebody has to say yes before a person who asks gets the course. */
    askFirst: boolean('ask_first').notNull().default(false),
    /** How many people can have the course at a time. Null: no limit. */
    places: integer('places'),
    /** When those who answer requests were last told that there are some. */
    requestsToldAt: timestamp('requests_told_at', { withTimezone: true }),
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
    check('catalog_settings_places', sql`${t.places} between 1 and 100000`),
    index('catalog_enabled_in_company')
      .on(t.organisationId, t.courseId)
      .where(sql`${t.enabled}`),
    uniqueIndex('join_code_in_company')
      .on(t.organisationId, t.joinCode)
      .where(sql`${t.joinCode} is not null`),
  ],
);
