import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';

/**
 * One row per launch handed to a site that may sign results (LAUNCH_RESULT_SENDERS), written as it
 * opens: a result counts only for a launch in here, and an earlier one keeps its place when the
 * course is opened again. Only signed scores are kept here. What a browser reports is practice, and
 * stays in `launch_results`.
 */
export const signedLaunches = pgTable(
  'signed_launches',
  {
    launchId: uuid('launch_id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    /** What it opened, so a score does not outlive a change of the content. */
    contentUrl: text('content_url').notNull(),
    launchTargetId: text('launch_target_id'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** From 0 to 1. Null until a signed one arrives. */
    score: doublePrecision('score'),
    /** When the far end signed that score, by its own clock: an older one never replaces it. */
    signedAt: timestamp('signed_at', { withTimezone: true }),
  },
  (t) => [
    index('signed_launches_attempt_opened').on(t.attemptId, t.openedAt),
    foreignKey({
      name: 'signed_launches_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('signed_launches_score_is_a_share', sql`${t.score} between 0 and 1`),
    check('signed_launches_score_is_signed', sql`(${t.score} is null) = (${t.signedAt} is null)`),
  ],
);
