import { and, eq, isNull, sql } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { type Transaction } from '../../audit.js';
import { handIns, type PeerAnswerJson, type PeerReviewJson, peerReviews } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { holdAccess } from '../access.js';
import { type LearningEvent } from '../events.js';
import { type Mine, mineOf } from '../hand-ins/mine.js';
import {
  refusalOf,
  type Standing,
  standingOf,
  type StandingRefusal,
} from '../hand-ins/standing.js';
import { holdAttempt } from '../items/total.js';
import { holdCourse } from '../launch.js';
import { type AttemptOwner } from '../progress.js';
import { pickWork } from './pick.js';
import { completeIfDone, countReviews, gradeAgain, holdAttempts } from './settle.js';
import { holdItem, type PeerTask, takingOf } from './taking.js';

/**
 * `superseded`: the learner began the course again. `taken_away`: that review is no longer theirs to
 * send. `sent`: they sent another answer already. `other_questions`: the answers fit no question.
 */
export type PeerRefusal =
  StandingRefusal | 'superseded' | 'taken_away' | 'sent' | 'other_questions';

export type PeerResult =
  ({ status: 'found'; events: LearningEvent[] } & Mine) | { status: PeerRefusal };

type Held = Standing & { peerReview: PeerReviewJson };

/**
 * The course and then the lesson, before any attempt, as a save of the course holds them. `others`:
 * the attempts that this changes besides the caller's own.
 */
async function holdMine(
  tx: Transaction,
  owner: AttemptOwner,
  others: readonly string[] = [],
): Promise<Held | { status: PeerRefusal }> {
  const early = await standingOf(tx, owner);
  if (!early) {
    return { status: 'not_found' };
  }
  await holdCourse(tx, { organisationId: owner.organisationId, courseId: early.courseId });
  await holdItem(tx, early.itemId);
  if (others.length > 0) {
    await holdAttempts(tx, [owner.attemptId, ...others]);
  } else {
    await holdAttempt(tx, sql`${owner.attemptId}::uuid`);
  }
  await holdAccess(tx, sql`${early.enrolmentId}::uuid`);
  const found = await standingOf(tx, owner);
  const refused = refusalOf(found, true);
  if (!found || refused) {
    return { status: refused ?? 'not_found' };
  }
  if (found.past) {
    return { status: 'superseded' };
  }
  const { peerReview } = found;
  return peerReview ? { ...found, peerReview } : { status: 'not_assignment' };
}

const taskOf = ({ organisationId }: AttemptOwner, { itemId, peerReview }: Held): PeerTask => ({
  organisationId,
  itemId,
  peerReview,
});

/**
 * Gives the caller the work of somebody else to review. Asked again while they have one, it is that
 * one. Without any to give, nothing changes, and the answer says what they wait for.
 */
export const takeWork = (db: Database, owner: AttemptOwner): Promise<PeerResult> =>
  db.transaction(async (tx) => {
    const held = await holdMine(tx, owner);
    if ('status' in held) {
      return held;
    }
    const now = await mineOf(tx, owner, held);
    if (now.peer?.toReview) {
      return { status: 'found', events: [], ...now };
    }
    const handInId = pickWork(await takingOf(tx, taskOf(owner, held)), owner.attemptId);
    if (handInId === undefined) {
      return { status: 'found', events: [], ...now };
    }
    const { organisationId, attemptId } = owner;
    await tx.insert(peerReviews).values({ organisationId, handInId, reviewerAttemptId: attemptId });
    return { status: 'found', events: [], ...(await mineOf(tx, owner, held)) };
  });

type SentAnswer = { words: string } | { points: number };

export interface SentReview extends AttemptOwner {
  reviewId: string;
  answers: readonly SentAnswer[];
}

/** Each answer with the question as it was asked. Undefined when they do not belong together. */
function withQuestions(
  { questions }: PeerReviewJson,
  answers: readonly SentAnswer[],
): PeerAnswerJson[] | undefined {
  const fits =
    questions.length === answers.length &&
    questions.every(({ answer }, at) => answer in answers[at]);
  return fits
    ? answers.map((answer, at) => ({ question: questions[at].text, ...answer }))
    : undefined;
}

/** The review as it was given to the caller. Another person's is as if it did not exist. */
async function reviewOf(tx: Transaction, { reviewId, attemptId, organisationId }: SentReview) {
  const [found] = await tx
    .select({ review: peerReviews, authorAttemptId: handIns.attemptId })
    .from(peerReviews)
    .innerJoin(handIns, eq(handIns.id, peerReviews.handInId))
    .where(
      and(
        eq(peerReviews.id, reviewId),
        eq(peerReviews.reviewerAttemptId, attemptId),
        eq(peerReviews.organisationId, organisationId),
      ),
    );
  return found;
}

/**
 * Keeps a review, once. It can complete the lesson for whoever handed the work in, and for the
 * caller. Sent again with the same answers, it is kept as it is.
 */
export const sendReview = (db: Database, sent: SentReview): Promise<PeerResult> =>
  db.transaction(async (tx) => {
    const early = await reviewOf(tx, sent);
    if (!early) {
      return { status: 'not_found' };
    }
    const { authorAttemptId } = early;
    const held = await holdMine(tx, sent, [authorAttemptId]);
    if ('status' in held) {
      return held;
    }
    const answers = withQuestions(held.peerReview, sent.answers);
    if (!answers) {
      return { status: 'other_questions' };
    }
    const review = (await reviewOf(tx, sent))?.review;
    if (!review || review.takenAwayAt) {
      return { status: 'taken_away' };
    }
    if (review.answers) {
      return isDeepStrictEqual(review.answers, answers)
        ? { status: 'found', events: [], ...(await mineOf(tx, sent, held)) }
        : { status: 'sent' };
    }
    await tx
      .update(peerReviews)
      .set({ answers, sentAt: sql`now()` })
      .where(and(eq(peerReviews.id, review.id), isNull(peerReviews.sentAt)));
    await countReviews(tx, review.handInId);
    const { organisationId } = sent;
    const events = [
      ...(await completeIfDone(tx, authorAttemptId)),
      ...(await gradeAgain(tx, { organisationId, courseId: held.courseId }, authorAttemptId)),
      ...(await completeIfDone(tx, sent.attemptId)),
    ];
    return { status: 'found', events, ...(await mineOf(tx, sent, held)) };
  });
