import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { attempts } from './attempts.js';
import { handIns } from './hand-ins.js';
import { organisations } from './organisations.js';
import { type PeerAnswerJson } from './peer-review-json.js';
import { users } from './people.js';

/**
 * The work of one learner that was given to another one to review, and what they said of it. It is
 * about the version that was handed in first. Learners are never told whose work or whose review.
 */
export const peerReviews = pgTable(
  'peer_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: uuid('organisation_id')
      .notNull()
      .references(() => organisations.id, { onDelete: 'cascade' }),
    handInId: uuid('hand_in_id')
      .notNull()
      .references(() => handIns.id, { onDelete: 'cascade' }),
    /** Of who reviews. Empty once they are deleted: what they said stays with the work. */
    reviewerAttemptId: uuid('reviewer_attempt_id').references(() => attempts.id, {
      onDelete: 'set null',
    }),
    givenAt: timestamp('given_at', { withTimezone: true }).notNull().defaultNow(),
    /** In the order of the questions. Empty until it is sent, and then kept as it is. */
    answers: jsonb('answers').$type<PeerAnswerJson[]>(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    /** A trainer took it away. It is kept, and counts for nothing. */
    takenAwayAt: timestamp('taken_away_at', { withTimezone: true }),
    takenAwayBy: uuid('taken_away_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [
    // Nobody gets the same work twice.
    unique('peer_reviews_hand_in_reviewer_unique').on(t.handInId, t.reviewerAttemptId),
    index('peer_reviews_reviewer').on(t.reviewerAttemptId),
    index('peer_reviews_organisation').on(t.organisationId),
    index('peer_reviews_taken_away_by')
      .on(t.takenAwayBy)
      .where(sql`${t.takenAwayBy} is not null`),
    check(
      'peer_reviews_sent_is_whole',
      sql`(${t.answers} is null) = (${t.sentAt} is null)
        and (${t.answers} is null or jsonb_array_length(${t.answers}) between 1 and 10)`,
    ),
  ],
);
