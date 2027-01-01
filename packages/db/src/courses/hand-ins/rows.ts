import { and, desc, eq, sql } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { attempts, handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { attemptItemId } from '../played.js';

export { decisionOf, isAccepted, isNewestAnswer, scoreOf } from './answer.js';

export type HandInRow = typeof handIns.$inferSelect;
export type HandInFormat = HandInRow['format'];

/** What is handed in: what was written, or the address of a link. */
export interface Work {
  format: HandInFormat;
  body: string;
}

/** Every version of one person's work in one round of the course, the newest first. */
export const versionsOf = (
  db: Database,
  { organisationId, attemptId }: Pick<HandInRow, 'organisationId' | 'attemptId'>,
): Promise<HandInRow[]> =>
  db
    .select()
    .from(handIns)
    .where(and(eq(handIns.organisationId, organisationId), eq(handIns.attemptId, attemptId)))
    .orderBy(desc(handIns.number));

/** Whether it was handed in before the learner began to renew their certificate. */
export const ofEarlierRound = sql<boolean>`(${attempts.pastItemId} is not null)`;

/** `attempts` are those of the same person at the same lesson, in every round of the course. */
export const ofSameLesson = (asked: Record<'enrolmentId' | 'itemId' | 'pastItemId', AnyPgColumn>) =>
  and(
    eq(asked.enrolmentId, attempts.enrolmentId),
    sql`coalesce(${asked.itemId}, ${asked.pastItemId}) = ${attemptItemId}`,
  );

export type MyVersion = HandInRow & { earlierRound: boolean };

/** What this learner handed in for the same assignment in every round, the newest round first. */
export async function versionsInAllRounds(
  db: Database,
  { organisationId, attemptId }: Pick<HandInRow, 'organisationId' | 'attemptId'>,
): Promise<MyVersion[]> {
  const asked = alias(attempts, 'asked');
  const rows = await db
    .select({ version: handIns, earlierRound: ofEarlierRound })
    .from(handIns)
    .innerJoin(attempts, eq(attempts.id, handIns.attemptId))
    .innerJoin(asked, ofSameLesson(asked))
    .where(and(eq(handIns.organisationId, organisationId), eq(asked.id, attemptId)))
    .orderBy(desc(attempts.number), desc(handIns.number));
  return rows.map(({ version, earlierRound }) => ({ ...version, earlierRound }));
}

/** Nothing waits for a trainer and nothing was accepted. `newest` is undefined for a first one. */
export const canHandIn = (newest: HandInRow | undefined): boolean =>
  newest === undefined || newest.decision === 'revise';
