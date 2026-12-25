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
    check('made_pictures_state_known', sql`${t.state} in ('making', 'made', 'failed')`),
    check('made_pictures_problem', sql`(${t.state} = 'failed') = (${t.problem} is not null)`),
  ],
);
