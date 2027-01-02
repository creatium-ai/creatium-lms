import { sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { changeByHand, isBusy } from '../../change-by-hand.js';
import { lockRules } from '../../enrolment-rules/due.js';
import { gradeCorrections } from '../../schema.js';
import { requireSeen } from '../../seen-name.js';
import { type Database } from '../../sign-in.js';
import { type LearningEvent } from '../events.js';
import { settle, type Corrected } from './settle.js';

/** One correction of a file. */
export interface FiledCorrection extends Corrected {
  attemptId: string;
  /** How many corrections there were when the file was held against the gradebook. */
  seen: number;
  score: number;
  reason: string;
}

/**
 * `changed_since`: what the file would do is not what the caller was shown. `busy`: something else
 * held these people for too long. After either nothing was written.
 */
export type CorrectByFileResult =
  { status: 'saved'; events: LearningEvent[] } | { status: 'changed_since' | 'busy' };

/** Holds the file against the gradebook, and says what to correct if that is what was shown. */
export type DecideCorrections = (
  tx: Transaction,
) => Promise<readonly FiledCorrection[] | 'changed_since'>;

/** As one correction does: the attempts first, each with its course's own, and then the enrolments. */
async function hold(tx: Transaction, given: readonly FiledCorrection[]): Promise<void> {
  const people = sql.param([...new Set(given.map(({ enrolmentId }) => enrolmentId))]);
  const attempts = sql.param(given.map(({ attemptId }) => attemptId));
  await tx.execute(sql`select 1 from attempts
    where enrolment_id = any(${people}::uuid[])
      and (id = any(${attempts}::uuid[]) or item_id is null)
    order by enrolment_id, number for no key update`);
  await tx.execute(sql`select 1 from enrolments where id = any(${people}::uuid[])
    order by id for no key update`);
}

async function write(
  tx: Transaction,
  actor: AuditActor,
  courseId: string,
  given: readonly FiledCorrection[],
): Promise<LearningEvent[]> {
  const { organisationId, id: correctedBy } = actor;
  given.forEach(({ reason }) => requireSeen('reason', reason));
  await tx.insert(gradeCorrections).values(
    given.map(({ attemptId, seen, score, reason }) => ({
      ...{ organisationId, attemptId, number: seen + 1, score, reason, correctedBy },
    })),
  );
  const records = given.map(({ userId }) => ({
    action: 'enrolment.grade_corrected' as const,
    targetId: userId,
    details: { courseId },
  }));
  await recordAudit(tx, actor, records);
  const people = new Map(given.map((one) => [one.enrolmentId, one]));
  return settle(tx, { organisationId, courseId }, [...people.values()]);
}

async function correctAll(
  tx: Transaction,
  actor: AuditActor,
  courseId: string,
  decide: DecideCorrections,
): Promise<CorrectByFileResult> {
  // Two files queue here, and so does new grading, which settles everyone in the course.
  await lockRules(tx, actor.organisationId);
  const early = await decide(tx);
  if (early === 'changed_since') {
    return { status: early };
  }
  if (early.length === 0) {
    return { status: 'saved', events: [] };
  }
  await hold(tx, early);
  const given = await decide(tx);
  return given === 'changed_since'
    ? { status: given }
    : { status: 'saved', events: await write(tx, actor, courseId, given) };
}

/**
 * Corrects every score of a file in one go, or none. `decide` is asked again once everyone is held:
 * it says the same as before, or that something changed.
 */
export async function correctByFile(
  db: Database,
  actor: AuditActor,
  courseId: string,
  decide: DecideCorrections,
): Promise<CorrectByFileResult> {
  try {
    return await changeByHand(db, (tx) => correctAll(tx, actor, courseId, decide));
  } catch (err) {
    if (isBusy(err)) {
      return { status: 'busy' };
    }
    throw err;
  }
}
