import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courseItems } from './course-modules.js';
import { enrolments } from './courses.js';
import { organisations } from './organisations.js';

/** One sitting of an enrollment, or of one item of its course. */
export const attempts = pgTable(
  'attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    enrolmentId: uuid('enrolment_id').notNull(),
    /** The item it is about. Empty for the course as a whole, which every enrolment has first. */
    itemId: uuid('item_id'),
    /** The item of an attempt that a renewal of the certificate set aside. `itemId` is then empty. */
    pastItemId: uuid('past_item_id'),
    /**
     * The course's own attempt is the one without an item and with the highest number. Items take
     * numbers from the same count, as an API from before modules writes with that key.
     * Below zero: set aside when the person began the course again. Nothing changes it any more.
     */
    number: integer('number').notNull().default(1),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    /** Share done, from 0 to 1. It only goes up. */
    progress: doublePrecision('progress').notNull().default(0),
    timeSpentSeconds: doublePrecision('time_spent_seconds').notNull().default(0),
    /** What only one kind of content needs, such as where a video was left. */
    state: jsonb('state').$type<Record<string, unknown>>().notNull().default({}),
    /** Set once and kept. */
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    unique('attempts_enrolment_number_unique').on(t.enrolmentId, t.number),
    // The latest finished lessons per enrollment. An open attempt has no entry.
    index('attempts_enrolment_finished')
      .on(t.enrolmentId, t.completedAt.desc(), t.number.desc())
      .where(sql`${t.completedAt} is not null`),
    // Target for composite keys that pin a result to the attempt's organisation.
    unique('attempts_id_organisation_id_unique').on(t.id, t.organisationId),
    uniqueIndex('attempts_enrolment_item')
      .on(t.enrolmentId, t.itemId)
      .where(sql`${t.itemId} is not null`),
    index('attempts_item')
      .on(t.itemId)
      .where(sql`${t.itemId} is not null`),
    index('attempts_past_item')
      .on(t.pastItemId)
      .where(sql`${t.pastItemId} is not null`),
    foreignKey({
      name: 'attempts_past_item_organisation_fk',
      columns: [t.pastItemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }),
    // No cascade: an item people have started is not deleted.
    foreignKey({
      name: 'attempts_item_organisation_fk',
      columns: [t.itemId, t.organisationId],
      foreignColumns: [courseItems.id, courseItems.organisationId],
    }),
    foreignKey({
      name: 'attempts_enrolment_organisation_fk',
      columns: [t.enrolmentId, t.organisationId],
      foreignColumns: [enrolments.id, enrolments.organisationId],
    }).onDelete('cascade'),
    check(
      'attempts_number_or_set_aside',
      sql`${t.number} >= 1 and ${t.pastItemId} is null or ${t.number} < 0 and ${t.itemId} is null`,
    ),
    check('attempts_course_comes_first', sql`${t.itemId} is null or ${t.number} > 1`),
    check('attempts_progress_is_a_share', sql`${t.progress} between 0 and 1`),
    check('attempts_time_spent_not_negative', sql`${t.timeSpentSeconds} >= 0`),
  ],
);
