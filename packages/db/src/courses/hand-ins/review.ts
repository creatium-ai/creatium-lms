import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { courses, handIns } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { enrolmentOfAttempt } from '../access.js';
import { saveContentResult } from '../content-result.js';
import { type LearningEvent } from '../events.js';
import { holdAttempt } from '../items/total.js';
import { notDeleted } from '../not-deleted.js';
import { countReviews } from '../peer-reviews/settle.js';
import { findHandIn, type HandInToReview, type OfCourse } from './for-review.js';
import { type HandInRow } from './rows.js';

export interface Review {
  decision: NonNullable<HandInRow['decision']>;
  comment: string | null;
  score: number | null;
}

/**
 * `reviewed`: a newer version came in, or somebody answered this one. `own`: nobody answers their
 * own work, whatever their role. Nothing was changed.
 */
export type ReviewResult =
  | { status: 'saved'; found: HandInToReview; events: LearningEvent[] }
  | { status: 'not_found' | 'not_published' | 'reviewed' | 'own' };

const isSaid = (row: HandInRow, by: string | null, { decision, comment, score }: Review) =>
  row.reviewedBy === by &&
  row.decision === decision &&
  row.comment === comment &&
  row.score === score;

/** The attempt and then the enrolment, the order of every writer. */
async function hold(tx: Transaction, attemptId: string): Promise<void> {
  await holdAttempt(tx, sql`${attemptId}::uuid`);
  await tx.execute(sql`select 1 from enrolments
    where id = ${enrolmentOfAttempt(sql`${attemptId}::uuid`)} for no key update`);
}

async function isPublished(tx: Transaction, courseId: string): Promise<boolean> {
  const [course] = await tx
    .select({ published: courses.published })
    .from(courses)
    .where(and(eq(courses.id, courseId), notDeleted));
  return course?.published ?? false;
}

async function save(
  tx: Transaction,
  actor: AuditActor,
  found: HandInToReview,
  { courseId, ...review }: Review & { courseId: string },
): Promise<LearningEvent[]> {
  await tx
    .update(handIns)
    .set({ ...review, reviewedAt: sql`now()`, reviewedBy: actor.id })
    .where(eq(handIns.id, found.handIn.id));
  await countReviews(tx, found.handIn.id);
  await recordAudit(tx, actor, {
    action: 'enrolment.hand_in_reviewed',
    targetId: found.learner.id,
    details: { courseId, decision: review.decision },
  });
  if (review.decision !== 'accept') {
    return [];
  }
  // The database changes no attempt of an earlier round, so work from before a renewal completes
  // nothing in the round that runs: the answer stays with the work.
  const said = { completed: true, progress: null, totalTimeSeconds: 0 };
  return (await saveContentResult(tx, found.handIn.attemptId, said, 'trainer'))?.events ?? [];
}

/**
 * Answers the newest version of someone's work, once. Accepting completes the lesson as any other
 * result does. Who may see it is asked again once everything is held. The learner's own last day
 * does not stop it: they handed in before that.
 */
export const reviewHandIn = (
  db: Database,
  actor: AuditActor,
  { scope, courseId, handInId, ...answer }: OfCourse & { handInId: string } & Review,
): Promise<ReviewResult> =>
  db.transaction(async (tx) => {
    const of = { scope, courseId, handInId };
    const { decision, comment, score } = answer;
    const review = { decision, comment, score };
    const early = await findHandIn(tx, of);
    if (!early) {
      return { status: 'not_found' };
    }
    if (early.learner.id === actor.id) {
      return { status: 'own' };
    }
    await hold(tx, early.handIn.attemptId);
    const found = await findHandIn(tx, of);
    if (!found) {
      return { status: 'not_found' };
    }
    if (isSaid(found.handIn, actor.id, review)) {
      return { status: 'saved', found, events: [] };
    }
    if (found.versions[0].id !== found.handIn.id || found.handIn.decision !== null) {
      return { status: 'reviewed' };
    }
    if (!(await isPublished(tx, courseId))) {
      return { status: 'not_published' };
    }
    const events = await save(tx, actor, found, { ...review, courseId });
    const saved = await findHandIn(tx, of);
    return saved ? { status: 'saved', found: saved, events } : { status: 'not_found' };
  });
