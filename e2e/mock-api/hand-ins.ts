// What learners hand in for assignments in the mock API: the same paths, statuses and shapes as the
// real ones (apps/api/src/routes/my-hand-ins.ts). A trainer's side is in hand-ins-trainer.ts.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HandInWorkBody,
  type ReviewHandInBody,
  type HandIn,
  type PeerAnswer,
  type MyHandIns,
  type PeerReviewContent,
} from '@open-lms/contracts';
import { answerHandInFiles, draftsOf, takeDrafts } from './hand-in-files.ts';
import { withItems, type MockEnrolment } from './courses.ts';
import {
  complete,
  courseRefusal,
  NOT_FOUND,
  NOT_VALID,
  ok as told,
  refuse,
  type Answer as LearnerAnswer,
} from './learning.ts';
import { changePeers, peerStanding } from './peer-reviews.ts';
import type { Session } from './sessions.ts';

// By attempt, the newest version first.
const versions = new Map<string, HandIn[]>();
const of = (attemptId: string): HandIn[] => versions.get(attemptId) ?? [];

const mine = (attemptId: string, peerReview?: PeerReviewContent): MyHandIns => {
  const items = of(attemptId);
  const files = draftsOf(attemptId);
  const newest = items.at(0);
  return {
    items,
    canHandIn: newest === undefined || newest.review?.decision === 'revise',
    ...(files.length > 0 && { files }),
    ...(peerReview && { peer: peerStanding(attemptId, peerReview, items) }),
  };
};

const itemOf = (session: Session, attemptId: string): MockEnrolment | undefined =>
  withItems(session.enrolments).find((held) => held.attempt?.attemptId === attemptId);

/** Keeps, removes or sends a file of someone at an assignment. False for another address. */
export const answerMyHandInFiles = (
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  session: Session | null,
): boolean =>
  answerHandInFiles(req, res, url, {
    isTheirs: (attemptId) => session !== null && itemOf(session, attemptId) !== undefined,
    mine,
    send: ({ status, body }) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    },
  });

/** Takes one more version, once for each press. False when it cannot be handed in now. */
function takeVersion(attemptId: string, { id: pressed, work, files: ids }: HandInWorkBody) {
  const before = of(attemptId);
  if (before.some((version) => version.id === pressed)) {
    return true;
  }
  const files = mine(attemptId).canHandIn ? takeDrafts(attemptId, ids ?? []) : undefined;
  if (!files) {
    return false;
  }
  const version: HandIn = {
    ...{ id: pressed, number: before.length + 1, work, review: null },
    handedInAt: new Date().toISOString(),
    ...(files.length > 0 && { files }),
  };
  versions.set(attemptId, [version, ...before]);
  return true;
}

/** Reads what a learner handed in, or takes one more version. */
export function answerMyHandIns(
  session: Session,
  attemptId: string,
  sent?: { body: unknown },
): LearnerAnswer {
  const item = itemOf(session, attemptId);
  const refused = courseRefusal(item);
  if (refused || item?.course.content?.kind !== 'assignment') {
    return refused ?? NOT_FOUND;
  }
  const { peerReview } = item.course.content;
  if (!sent) {
    return told(mine(attemptId, peerReview));
  }
  const body = HandInWorkBody.safeParse(sent.body);
  if (!body.success) {
    return NOT_VALID;
  }
  return takeVersion(attemptId, body.data)
    ? told(mine(attemptId, peerReview))
    : refuse(409, 'conflict');
}

/** Gives a learner the work of somebody else, or takes what they say of it. */
export function answerMyPeers(
  session: Session,
  attemptId: string,
  { isSent, body }: { isSent: boolean; body: unknown },
): LearnerAnswer {
  const item = itemOf(session, attemptId);
  const content = item?.course.content;
  const refused = courseRefusal(item);
  if (refused || content?.kind !== 'assignment' || !content.peerReview) {
    return refused ?? NOT_FOUND;
  }
  return changePeers(attemptId, isSent, body)
    ? told(mine(attemptId, content.peerReview))
    : NOT_VALID;
}

/** The same version with a trainer's answer. */
export const answered = (
  version: HandIn,
  { decision, comment, score }: ReviewHandInBody,
): HandIn => ({
  ...version,
  review: { decision, comment, score, reviewedAt: new Date().toISOString() },
});

/** Another learner says what they think of the newest work, from somewhere the test does not look. */
export function receiveFor(session: Session, itemId: string, answers: PeerAnswer[]): void {
  const item = withItems(session.enrolments).find(({ course }) => course.id === itemId);
  const attemptId = item?.attempt?.attemptId ?? '';
  const [newest, ...earlier] = of(attemptId);
  if (!item?.attempt || !newest) {
    throw new Error('mock: nothing was handed in for this lesson');
  }
  const reviews = [...(newest.reviews ?? []), { id: newest.id, answers }];
  versions.set(attemptId, [{ ...newest, reviews }, ...earlier]);
  const { content } = item.course;
  const peerReview = content?.kind === 'assignment' ? content.peerReview : undefined;
  if (peerReview && peerStanding(attemptId, peerReview, of(attemptId)).next === 'done') {
    complete(item, item.attempt, new Date().toISOString());
  }
}

/** A trainer answers the newest work of a learner, from somewhere the test does not look. */
export function reviewFor(session: Session, itemId: string, review: ReviewHandInBody): void {
  const item = withItems(session.enrolments).find(({ course }) => course.id === itemId);
  const attempt = item?.attempt;
  const [newest, ...earlier] = of(attempt?.attemptId ?? '');
  if (!item || !attempt || !newest) {
    throw new Error('mock: nothing was handed in for this lesson');
  }
  versions.set(attempt.attemptId, [answered(newest, review), ...earlier]);
  if (review.decision === 'accept') {
    complete(item, attempt, new Date().toISOString());
  }
}
