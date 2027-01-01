import { type SQL, sql } from 'drizzle-orm';
import { type attempts, type handIns } from '../../schema.js';

type Decision = (typeof handIns.$inferSelect)['decision'];

/** What a trainer gave, or else the points of the learners who reviewed it. */
export const scoreOf: SQL<number | null> = sql<
  number | null
>`coalesce(hand_ins.score, hand_ins.peer_score)`;

/**
 * The answer that stands: once enough learners reviewed a work it is accepted, unless a trainer says
 * otherwise. Everything that asks whether a score is final asks this.
 */
export const decisionOf: SQL<Decision> = sql<Decision>`coalesce(hand_ins.decision, case when hand_ins.peers_done_at is not null then 'accept' end)`;

/** Whether the newest version of this attempt is accepted. Until then no score of it is corrected. */
export const isAccepted = (attemptId: SQL): SQL<boolean> => sql<boolean>`coalesce((
  select ${decisionOf} from hand_ins where hand_ins.attempt_id = ${attemptId}
  order by hand_ins.number desc limit 1) = 'accept', false)`;

/** The newest version that was answered: the only one whose score is the lesson's. */
export const isNewestAnswer = (attemptId: SQL | typeof attempts.id): SQL => sql`hand_ins.number = (
  select max(answered.number) from hand_ins answered
  where answered.attempt_id = ${attemptId}
    and (answered.decision is not null or answered.peers_done_at is not null))`;
