import { sql } from 'drizzle-orm';
import { boolean, foreignKey, index, pgTable, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';

export const courseCatalogSettings = pgTable(
  'course_catalog_settings',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    enabled: boolean('enabled').notNull().default(false),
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
  ],
);
