import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { bytea, PICTURE_BYTES } from './brand.js';
import { courses } from './courses.js';
import { organisations } from './organisations.js';

const MADE_STATES = ['making', 'made', 'failed'] as const;

const organisationId = () =>
  uuid('organisation_id').references(() => organisations.id, { onDelete: 'cascade' });

/** What a company chose about made course pictures. No row means the defaults. */
export const coursePictureSettings = pgTable('course_picture_settings', {
  organisationId: organisationId().primaryKey(),
  forNewCourses: boolean('for_new_courses').notNull().default(false),
});

/**
 * Each time a picture was asked for at the company's AI provider. It counts towards the day's limit
 * whatever came of it, so a row outlives its course.
 */
export const madePictures = pgTable(
  'made_pictures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: organisationId().notNull(),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    state: text('state', { enum: MADE_STATES }).notNull().default('making'),
    /** Why it failed: one of `MADE_PICTURE_PROBLEMS`. */
    problem: text('problem'),
    /** A short-lived webp for the editor who requested it. Never a published cover. */
    preview: bytea('preview'),
    previewOwner: uuid('preview_owner'),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
    /** Given up at this time, also when the server that made it is gone. */
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('made_pictures_org_asked').on(t.organisationId, t.askedAt),
    index('made_pictures_course_asked').on(t.courseId, t.askedAt),
    uniqueIndex('made_pictures_one_at_a_time')
      .on(t.courseId)
      .where(sql`${t.state} = 'making'`),
    check(
      'made_pictures_preview',
      sql`(${t.preview} is null and ${t.previewOwner} is null)
      or (${t.preview} is not null and ${t.previewOwner} is not null and ${t.state} = 'made'
      and octet_length(${t.preview}) between 1 and ${sql.raw(String(PICTURE_BYTES))})`,
    ),
    check('made_pictures_state_known', sql`${t.state} in ('making', 'made', 'failed')`),
    check('made_pictures_problem', sql`(${t.state} = 'failed') = (${t.problem} is not null)`),
  ],
);
