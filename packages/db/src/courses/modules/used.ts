import { eq, exists, or, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { attempts, courseItems, handIns, peerReviews, pollAnswers } from '../../schema.js';
import { isAt } from '../played.js';

/** Someone has opened the item. */
export const isStarted = (tx: Transaction) =>
  exists(tx.select({ id: attempts.id }).from(attempts).where(isAt(courseItems.id))).mapWith(
    Boolean,
  );

/** People answered this poll, or were given work of others to review for this assignment. */
export const isAnswered = (tx: Transaction) =>
  sql`${or(
    exists(
      tx
        .select({ id: attempts.id })
        .from(pollAnswers)
        .innerJoin(attempts, eq(attempts.id, pollAnswers.attemptId))
        .where(isAt(courseItems.id)),
    ),
    exists(
      tx
        .select({ id: attempts.id })
        .from(peerReviews)
        .innerJoin(handIns, eq(handIns.id, peerReviews.handInId))
        .innerJoin(attempts, eq(attempts.id, handIns.attemptId))
        .where(isAt(courseItems.id)),
    ),
  )}`.mapWith(Boolean);
