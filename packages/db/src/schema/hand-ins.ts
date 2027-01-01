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

export const HAND_IN_FORMATS = ['text', 'link'] as const;
export const HAND_IN_DECISIONS = ['accept', 'revise'] as const;

/**
 * One version of what someone handed in for an assignment. A newer version is a new row, so what
 * was handed in before stays readable. The id is made by the page, so a retry adds nothing.
 */
export const handIns = pgTable(
  'hand_ins',
  {
    id: uuid('id').primaryKey(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    attemptId: uuid('attempt_id').notNull(),
    /** 1 for the first version. */
    number: integer('number').notNull(),
    format: text('format', { enum: HAND_IN_FORMATS }).notNull(),
    /** What was written, or the address of a link. */
    body: text('body').notNull(),
    handedInAt: timestamp('handed_in_at', { withTimezone: true }).notNull().defaultNow(),
    /** Empty while it waits for a trainer. Set once and kept. */
    decision: text('decision', { enum: HAND_IN_DECISIONS }),
    comment: text('comment'),
    /** From 0 to 100. It changes no skill level. */
    score: integer('score'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    /** When it had as many reviews of other learners as it gets. Empty where a trainer reviews. */
    peersDoneAt: timestamp('peers_done_at', { withTimezone: true }),
    /** Their points in percent. A score that a trainer gave comes before it. */
    peerScore: integer('peer_score'),
  },
  (t) => [
    unique('hand_ins_attempt_number_unique').on(t.attemptId, t.number),
    // For the files of a version, which are of the same attempt.
    unique('hand_ins_id_attempt_unique').on(t.id, t.attemptId),
    // For the delete of a person, which looks for the reviews they wrote.
    index('hand_ins_reviewed_by')
      .on(t.reviewedBy)
      .where(sql`${t.reviewedBy} is not null`),
    foreignKey({
      name: 'hand_ins_attempt_organisation_fk',
      columns: [t.attemptId, t.organisationId],
      foreignColumns: [attempts.id, attempts.organisationId],
    }).onDelete('cascade'),
    check('hand_ins_number_positive', sql`${t.number} >= 1`),
    check('hand_ins_format_known', sql`${t.format} in ('text', 'link')`),
    check('hand_ins_body_length', sql`char_length(${t.body}) between 1 and 5000`),
    check('hand_ins_decision_known', sql`${t.decision} in ('accept', 'revise')`),
    check('hand_ins_comment_length', sql`char_length(${t.comment}) between 1 and 5000`),
    check('hand_ins_score_in_range', sql`${t.score} between 0 and 100`),
    check('hand_ins_peer_score_in_range', sql`${t.peerScore} between 0 and 100`),
    check(
      'hand_ins_review_is_whole',
      sql`(${t.decision} is null) = (${t.reviewedAt} is null)
        and (${t.decision} is not null
          or (${t.comment} is null and ${t.score} is null and ${t.reviewedBy} is null))`,
    ),
    check(
      'hand_ins_changes_are_said',
      sql`${t.decision} is distinct from 'revise' or ${t.comment} is not null`,
    ),
  ],
);
