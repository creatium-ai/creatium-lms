import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { bytea, PICTURE_BYTES, PICTURE_CONTENT_TYPES } from './brand.js';
import { courses } from './courses.js';

/**
 * The picture someone uploaded for a course. Kept here and not in object storage for the reason a
 * brand picture is. `courses.cover_version` is written with it, in one transaction.
 */
export const coursePictures = pgTable(
  'course_pictures',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    version: uuid('version').notNull(),
    contentType: text('content_type', { enum: PICTURE_CONTENT_TYPES }).notNull(),
    bytes: bytea('bytes').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'course_pictures_course_organisation_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_pictures_organisation').on(t.organisationId),
    check(
      'course_pictures_content_type_known',
      sql`${t.contentType} in ('image/webp', 'image/jpeg', 'image/png')`,
    ),
    check(
      'course_pictures_size',
      sql`octet_length(${t.bytes}) between 1 and ${sql.raw(String(PICTURE_BYTES))}`,
    ),
  ],
);
