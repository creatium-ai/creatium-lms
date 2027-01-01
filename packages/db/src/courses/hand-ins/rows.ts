import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { attempts, handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { attemptItemId } from '../played.js';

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

/** What a trainer gave, or else the points of the learners who reviewed it. */
export const scoreOf: SQL<number | null> = sql<
  number | null
>`coalesce(hand_ins.score, hand_ins.peer_score)`;

/**
 * The answer that stands: once enough learners reviewed a work it is accepted, unless a trainer says
 * otherwise. Everything that asks whether a score is final asks this.
 */
export const decisionOf: SQL<HandInRow['decision']> = sql<
  HandInRow['decision']
>`coalesce(hand_ins.decision, case when hand_ins.peers_done_at is not null then 'accept' end)`;

/** Whether the newest version of this attempt is accepted. Until then no score of it is corrected. */
export const isAccepted = (attemptId: SQL): SQL<boolean> => sql<boolean>`coalesce((
  select ${decisionOf} from hand_ins where hand_ins.attempt_id = ${attemptId}
  order by hand_ins.number desc limit 1) = 'accept', false)`;

/** The newest version that was answered: the only one whose score is the lesson's. */
export const isNewestAnswer = (attemptId: SQL | typeof attempts.id): SQL => sql`hand_ins.number = (
  select max(answered.number) from hand_ins answered
  where answered.attempt_id = ${attemptId}
    and (answered.decision is not null or answered.peers_done_at is not null))`;

/** Nothing waits for a trainer and nothing was accepted. `newest` is undefined for a first one. */
export const canHandIn = (newest: HandInRow | undefined): boolean =>
  newest === undefined || newest.decision === 'revise';
