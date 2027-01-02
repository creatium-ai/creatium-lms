import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  jsonb,
  pgTable,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { organisations } from './organisations.js';

/** What a coach or roleplay said through the learner's browser, kept for their next session. */
export interface CoachNote {
  /** From 0 to 1, like that of a skill. */
  score: number | null;
  skills: { name: string; score: number | null; improve?: string }[];
}

/**
 * One row per finished session of a coach or roleplay, named after its launch. Every session is
 * kept, so practice can be followed over time. It is what a browser reported: practice only.
 */
export const launchResults = pgTable(
  'launch_results',
  {
    launchId: uuid('launch_id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    /** From 0 to 1. Null until the coach or roleplay sends one, and for good if it never does. */
    score: doublePrecision('score'),
    /**
     * For the learner's own coaches only, while memory is on. No report, admin page, completion or
     * skill level may read it: a browser reported it, and learners are told that admins never see it.
     */
    coachNote: jsonb('coach_note').$type<CoachNote>(),
    /** A delayed report may still add a score, but cannot restore a deleted note. */
    noteForgotten: boolean('note_forgotten').notNull().default(false),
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
