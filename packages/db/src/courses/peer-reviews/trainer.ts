import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import {
  attempts,
  courseItems,
  enrolments,
  type PeerAnswerJson,
  type PeerReviewJson,
  peerReviews,
  users,
} from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { personInScope, type UnitScope } from '../../unit-scope.js';
import { type LearningEvent } from '../events.js';
import { findHandIn, type HandInToReview, type OfCourse } from '../hand-ins/for-review.js';
import { holdCourse } from '../launch.js';
import { tellReviewer } from './notice.js';
import { pickReviewer } from './pick.js';
import { countReviews, gradeAgain, holdAttempts } from './settle.js';
import { holdItem, type PeerTask, takingOf } from './taking.js';

export interface ReviewOfWork {
  id: string;
  /** Null for someone who was deleted, or whose progress the reader may not see. */
  reviewer: { id: string; name: string | null; email: string } | null;
  sentAt: Date | null;
  takenAway: boolean;
  answers: PeerAnswerJson[];
}

/** What other learners said of one work, with who did, for a trainer. */
export interface PeersOfWork {
  peerReview: PeerReviewJson;
  reviews: ReviewOfWork[];
}

/** The reviews are all of the version that was handed in first. */
const firstOf = ({ versions }: HandInToReview) => versions[versions.length - 1];

const coveredBy = (scope: UnitScope) =>
  sql<boolean>`coalesce(${personInScope(scope, users.id) ?? sql`true`}, false)`;

/** Undefined where only a trainer reviews. */
export async function peersOf(
  db: Database,
  scope: UnitScope,
  found: HandInToReview,
): Promise<PeersOfWork | undefined> {
  const [item] = await db
    .select({ peerReview: courseItems.peerReview })
    .from(courseItems)
    .where(eq(courseItems.id, found.lesson.id));
  if (!item?.peerReview) {
    return undefined;
  }
  const rows = await db
    .select({
      review: peerReviews,
      reviewer: { id: users.id, name: users.displayName, email: users.email },
      isCovered: coveredBy(scope),
    })
    .from(peerReviews)
    .leftJoin(attempts, eq(attempts.id, peerReviews.reviewerAttemptId))
    .leftJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .leftJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(peerReviews.handInId, firstOf(found).id),
        eq(peerReviews.organisationId, scope.organisationId),
      ),
    )
    .orderBy(asc(peerReviews.givenAt), asc(peerReviews.id));
  const reviews = rows.map(({ review, reviewer, isCovered }) => ({
    id: review.id,
    reviewer: isCovered ? reviewer : null,
    sentAt: review.sentAt,
    takenAway: review.takenAwayAt !== null,
    answers: review.answers ?? [],
  }));
  return { peerReview: item.peerReview, reviews };
}

/** `nobody`: nobody else who handed in can review it. `own`: nobody steers their own reviews. */
export type PeerChangeResult =
  | { status: 'saved'; found: HandInToReview; events: LearningEvent[] }
  | { status: 'not_found' | 'own' | 'reviewed' | 'nobody' | 'not_assignment' };

type Change = OfCourse & { handInId: string };

interface Held {
  found: HandInToReview;
  task: PeerTask;
}

/** The course, the lesson and the attempt of who handed it in: the order of a learner's review. */
async function holdWork(
  tx: Transaction,
  actor: AuditActor,
  of: Change,
): Promise<Held | { status: 'not_found' | 'own' | 'not_assignment' }> {
  const early = await findHandIn(tx, of);
  if (!early) {
    return { status: 'not_found' };
  }
  if (early.learner.id === actor.id) {
    return { status: 'own' };
  }
  const { organisationId } = of.scope;
  await holdCourse(tx, { organisationId, courseId: of.courseId });
  await holdItem(tx, early.lesson.id);
  await holdAttempts(tx, [early.handIn.attemptId]);
  const found = await findHandIn(tx, of);
  const peers = found && (await peersOf(tx, of.scope, found));
  if (!found || !peers) {
    return { status: found ? 'not_assignment' : 'not_found' };
  }
  const { peerReview } = peers;
  return { found, task: { itemId: found.lesson.id, organisationId, peerReview } };
}

interface Changed {
  action: 'given' | 'removed';
  found: HandInToReview;
  events?: LearningEvent[];
}

async function saved(
  tx: Transaction,
  actor: AuditActor,
  of: Change,
  { action, found, events = [] }: Changed,
): Promise<PeerChangeResult> {
  await recordAudit(tx, actor, {
    action: `enrolment.peer_review_${action}`,
    targetId: found.learner.id,
    details: { courseId: of.courseId },
  });
  const now = await findHandIn(tx, of);
  return now ? { status: 'saved', found: now, events } : { status: 'not_found' };
}

/** Takes one review away, sent or not. Who wrote it is not asked for the same work again. */
export const takeAwayReview = (
  db: Database,
  actor: AuditActor,
  { reviewId, ...of }: Change & { reviewId: string },
): Promise<PeerChangeResult> =>
  db.transaction(async (tx) => {
    const held = await holdWork(tx, actor, of);
    if ('status' in held) {
      return held;
    }
    const { found } = held;
    const { id: handInId } = firstOf(found);
    const isIt = and(eq(peerReviews.id, reviewId), eq(peerReviews.handInId, handInId));
    const taken = await tx
      .update(peerReviews)
      .set({ takenAwayAt: sql`now()`, takenAwayBy: actor.id })
      .where(and(isIt, isNull(peerReviews.takenAwayAt)))
      .returning({ id: peerReviews.id });
    if (taken.length === 0) {
      const isThere = (await tx.$count(peerReviews, isIt)) > 0;
      return isThere ? { status: 'saved', found, events: [] } : { status: 'not_found' };
    }
    await countReviews(tx, handInId);
    const course = { organisationId: of.scope.organisationId, courseId: of.courseId };
    const events = await gradeAgain(tx, course, found.handIn.attemptId);
    return saved(tx, actor, of, { action: 'removed', found, events });
  });

/** Whose progress the trainer reads, by their attempts. */
async function covered(
  tx: Transaction,
  scope: UnitScope,
  { itemId }: PeerTask,
): Promise<ReadonlySet<string>> {
  const rows = await tx
    .select({ id: attempts.id })
    .from(attempts)
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(and(eq(attempts.itemId, itemId), personInScope(scope, users.id)));
  return new Set(rows.map(({ id }) => id));
}

/** Gives the work to one more learner: whoever owes a review, and then who gave the fewest. They are told. */
export const giveToSomeone = (
  db: Database,
  actor: AuditActor,
  of: Change,
): Promise<PeerChangeResult> =>
  db.transaction(async (tx) => {
    const held = await holdWork(tx, actor, of);
    if ('status' in held) {
      return held;
    }
    const { found, task } = held;
    const first = firstOf(found);
    if (first.decision !== null) {
      return { status: 'reviewed' };
    }
    const mayGet = await covered(tx, of.scope, task);
    const reviewerAttemptId = pickReviewer(await takingOf(tx, task), first.id, (attemptId) =>
      mayGet.has(attemptId),
    );
    if (!reviewerAttemptId) {
      return { status: 'nobody' };
    }
    const { organisationId } = of.scope;
    await tx.insert(peerReviews).values({ organisationId, handInId: first.id, reviewerAttemptId });
    const { title: lesson } = found.lesson;
    await tellReviewer(tx, { organisationId, courseId: of.courseId, lesson, reviewerAttemptId });
    return saved(tx, actor, of, { action: 'given', found });
  });
