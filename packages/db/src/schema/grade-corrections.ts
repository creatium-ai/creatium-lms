import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';
import { users } from './people.js';

/**
 * Every time a trainer corrected someone's score in a lesson. The newest one counts in the place of
 * what the lesson reported, which is kept as it was. A row is never changed: another correction, or
 * taking one back, is a new row.
 */
export const gradeCorrections = pgTable(
  'grade_corrections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    /** The attempt at the lesson, so a correction is of one round. */
    attemptId: uuid('attempt_id').notNull(),
    /** 1 for the first. */
    number: integer('number').notNull(),
    /** From 0 to 100. Empty: the correction was taken back, and what the lesson reported counts. */
    score: integer('score'),
    reason: text('reason').notNull(),
    correctedAt: timestamp('corrected_at', { withTimezone: true }).notNull().defaultNow(),
    correctedBy: uuid('corrected_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    unique('grade_corrections_attempt_number_unique').on(t.attemptId, t.number),
    // For the delete of a person, which looks for the corrections they made.
    index('grade_corrections_corrected_by')
      .on(t.correctedBy)
      .where(sql`${t.correctedBy} is not null`),
    foreignKey({
      name: 'grade_corrections_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('grade_corrections_number_positive', sql`${t.number} >= 1`),
    check('grade_corrections_score_in_range', sql`${t.score} between 0 and 100`),
    check('grade_corrections_reason_length', sql`char_length(${t.reason}) between 1 and 200`),
  ],
);
