import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  foreignKey,
  index,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';

/**
 * One row per finished session of a coach or roleplay, named after its launch. Every session is
 * kept, so practice can be followed over time.
 */
export const launchResults = pgTable(
  'launch_results',
  {
    launchId: uuid('launch_id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    /**
     * From 0 to 1. Null until the server of the coach or roleplay sends one signed, and for good if
     * it never does. The first version kept what a browser said, so reports do not read it here.
     */
    score: doublePrecision('score'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('launch_results_attempt_recorded').on(t.attemptId, t.recordedAt),
    foreignKey({
      name: 'launch_results_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('launch_results_score_is_a_share', sql`${t.score} between 0 and 1`),
  ],
);
