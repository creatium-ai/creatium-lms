import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { courses, gradeCorrections } from '../../schema.js';
import { requireSeen } from '../../seen-name.js';
import { type Database } from '../../sign-in.js';
import { type LearningEvent } from '../events.js';
import { addUpEnrolment, holdAttempt } from '../items/total.js';
import { notDeleted } from '../not-deleted.js';
import {
  findLessonToCorrect,
  type LessonOfPerson,
  type LessonToCorrect,
  type NotYet,
} from './rows.js';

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

/** The score as it is once nobody else can change it, or why it cannot be corrected. */
async function findHeld(tx: Transaction, of: LessonOfPerson) {
  const early = await findLessonToCorrect(tx, of);
  if (!early) {
    return { status: 'not_found' as const };
  }
  if (early.attemptId !== null) {
    await hold(tx, early);
  }
  const held = await findLessonToCorrect(tx, of);
  if (!held) {
    return { status: 'not_found' as const };
  }
  const { attemptId, notYet } = held;
  if (notYet !== null || attemptId === null) {
    return { status: notYet ?? ('not_started' as const) };
  }
  // They opened it, or began a renewal, between the two reads: nothing of this attempt is held.
  return attemptId === early.attemptId
    ? { ...held, attemptId }
    : { status: 'changed_meanwhile' as const };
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
 * The grade is looked at again: with the new score it may reach the pass grade, and then the course
 * is completed. Publishing a draft does this for everyone. A completion is never taken back.
 */
async function settle(
  tx: Transaction,
  { enrolmentId }: LessonToCorrect,
  who: Omit<LearningEvent, 'type' | 'attemptId'>,
): Promise<LearningEvent[]> {
  const [course] = await tx
    .select({ published: courses.published })
    .from(courses)
    .where(
      and(eq(courses.id, who.courseId), eq(courses.organisationId, who.organisationId), notDeleted),
    );
  const attemptId = course?.published ? await addUpEnrolment(tx, enrolmentId) : undefined;
  return attemptId === undefined ? [] : [{ type: 'course_completed', ...who, attemptId }];
}

/**
 * Corrects one person's score in one lesson. What the lesson reported stays beside it. Who may see
 * the person is asked again once everything is held.
 */
export const correctGrade = (
  db: Database,
  actor: AuditActor,
  { score, reason, seen, ...of }: LessonOfPerson & Correction,
): Promise<CorrectionResult> =>
  db.transaction(async (tx) => {
    const { courseId, userId } = of;
    if (userId === actor.id) {
      return { status: 'own' };
    }
    const held = await findHeld(tx, of);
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
    const events = await settle(tx, held, { organisationId, userId, courseId });
    const saved = await findLessonToCorrect(tx, of);
    return saved
      ? { status: 'saved', lesson: saved, changed: true, events }
      : { status: 'not_found' };
  });
