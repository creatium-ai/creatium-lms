import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { users } from './people.js';

export const TERM_STATES = ['accepted', 'waiting', 'declined'] as const;

/** Whether people in a course can suggest terms. No row means they cannot. */
export const courseGlossaries = pgTable(
  'course_glossaries',
  {
    courseId: uuid('course_id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    suggestions: boolean('suggestions').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'course_glossaries_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_glossaries_organisation').on(t.organisationId),
  ],
);

/**
 * A word of a course and what it means, as plain text. Only an accepted one is shown to others.
 * One that waits or was declined is for its author and the person who suggested it.
 */
export const courseTerms = pgTable(
  'course_terms',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    term: text('term').notNull(),
    meaning: text('meaning').notNull(),
    state: text('state', { enum: TERM_STATES }).notNull(),
    /** Null for one that an author wrote, or whose person is gone. */
    suggestedBy: uuid('suggested_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'course_terms_course_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete('cascade'),
    index('course_terms_list').on(t.organisationId, t.courseId, t.state, t.createdAt),
    index('course_terms_suggested_by')
      .on(t.suggestedBy, t.courseId)
      .where(sql`${t.suggestedBy} is not null`),
    uniqueIndex('course_terms_once')
      .on(t.courseId, sql`lower(${t.term})`)
      .where(sql`${t.state} = 'accepted'`),
    check('course_terms_term', sql`char_length(${t.term}) between 1 and 80`),
    check('course_terms_meaning', sql`char_length(${t.meaning}) between 1 and 400`),
    check('course_terms_state', sql`${t.state} in ('accepted', 'waiting', 'declined')`),
  ],
);
