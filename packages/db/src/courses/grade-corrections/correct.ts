import { sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { gradeCorrections } from '../../schema.js';
import { requireSeen } from '../../seen-name.js';
import { type Database } from '../../sign-in.js';
import { type LearningEvent } from '../events.js';
import { holdAttempt } from '../items/total.js';
import {
  findLessonToCorrect,
  type ScoreOfPerson,
  type LessonToCorrect,
  type NotYet,
} from './rows.js';
import { settle } from './settle.js';

export interface Correction {
  /** From 0 to 100. Null takes the last correction back. */
  score: number | null;
  reason: string;
  /** How many corrections the sender saw. */
  seen: number;
}

/**
 * `changed_meanwhile`: somebody corrected it since the sender read it. `own`: nobody corrects their
 * own score, whatever their role. Nothing was changed.
 */
export type CorrectionResult =
  | { status: 'saved'; lesson: LessonToCorrect; changed: boolean; events: LearningEvent[] }
  | { status: 'not_found' | 'own' | 'changed_meanwhile' | NotYet };

/** The attempt and then the enrolment, the order of every writer. */
async function hold(tx: Transaction, { attemptId, enrolmentId }: LessonToCorrect): Promise<void> {
  await holdAttempt(tx, sql`${attemptId}::uuid`);
  await tx.execute(sql`select 1 from enrolments where id = ${enrolmentId} for no key update`);
}

type Held =
  | (LessonToCorrect & { attemptId: string })
  | { status: 'not_found' | 'own' | 'changed_meanwhile' | NotYet };

/** The score as it is once nobody else can change it, or why it cannot be corrected. */
async function findHeld(tx: Transaction, of: ScoreOfPerson, actorId: string | null): Promise<Held> {
  const early = await findLessonToCorrect(tx, of);
  if (!early) {
    return { status: 'not_found' };
  }
  // Only once it is found, so that nobody learns what there is from this answer.
  if (of.userId === actorId) {
    return { status: 'own' };
  }
  if (early.attemptId !== null) {
    await hold(tx, early);
  }
  const held = await findLessonToCorrect(tx, of);
  if (!held) {
    return { status: 'not_found' };
  }
  const { attemptId, notYet } = held;
  if (notYet !== null || attemptId === null) {
    return { status: notYet ?? 'not_started' };
  }
  // They opened it, or began a renewal, between the two reads: nothing of this attempt is held.
  return attemptId === early.attemptId ? { ...held, attemptId } : { status: 'changed_meanwhile' };
}

/** What was asked for is there already: a retry, or nothing to take back. */
function isSaid({ corrections: [last] }: LessonToCorrect, by: string | null, asked: Correction) {
  if (!last) {
    return asked.score === null;
  }
  const isRetry =
    last.number === asked.seen + 1 && last.correctedBy === by && last.reason === asked.reason;
  return last.score === asked.score && (isRetry || asked.score === null);
}

/**
 * Corrects one person's score in one lesson. What the lesson reported stays beside it. Who may see
 * the person is asked again once everything is held.
 */
export const correctGrade = (
  db: Database,
  actor: AuditActor,
  { score, reason, seen, ...of }: ScoreOfPerson & Correction,
): Promise<CorrectionResult> =>
  db.transaction(async (tx) => {
    const { courseId, userId } = of;
    const held = await findHeld(tx, of, actor.id);
    if ('status' in held) {
      return held;
    }
    if (isSaid(held, actor.id, { score, reason, seen })) {
      return { status: 'saved', lesson: held, changed: false, events: [] };
    }
    const last = held.corrections[0]?.number ?? 0;
    if (last !== seen) {
      return { status: 'changed_meanwhile' };
    }
    requireSeen('reason', reason);
    const { organisationId } = actor;
    const row = { organisationId, attemptId: held.attemptId, number: last + 1, score, reason };
    await tx.insert(gradeCorrections).values({ ...row, correctedBy: actor.id });
    await recordAudit(tx, actor, {
      action: 'enrolment.grade_corrected',
      targetId: userId,
      details: { courseId },
    });
    const person = { enrolmentId: held.enrolmentId, userId };
    const events = await settle(tx, { organisationId, courseId }, [person]);
    const saved = await findLessonToCorrect(tx, of);
    return saved
      ? { status: 'saved', lesson: saved, changed: true, events }
      : { status: 'not_found' };
  });
