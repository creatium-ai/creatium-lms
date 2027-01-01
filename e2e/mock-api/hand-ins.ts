// The hand-ins of assignments in the mock API: the same paths, permission, statuses and shapes as
// the real ones (apps/api/src/routes/my-hand-ins.ts and hand-ins.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HandInsQuery,
  HandInWorkBody,
  ReviewHandInBody,
  type CourseHandIns,
  type HandIn,
  type HandInForReview,
  type HandInRow,
  type MyHandIns,
  type PeerReviewContent,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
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
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import type { Session } from './sessions.ts';

const COURSE = /^\/progress\/courses\/([^/]+)\/hand-ins(?:\/([^/]+)(\/review)?)?$/;
const CONTROL_PATH = '/__hand-ins/control';
const FIRST_DAY = '2026-12-14T09:00:00.000Z';
const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;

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
  session: Session | undefined,
): boolean =>
  answerHandInFiles(req, res, url, {
    isTheirs: (attemptId) => session !== undefined && itemOf(session, attemptId) !== undefined,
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

const answered = (version: HandIn, { decision, comment, score }: ReviewHandInBody): HandIn => ({
  ...version,
  review: { decision, comment, score, reviewedAt: new Date().toISOString() },
});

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

/** One learner's work, that waits for whoever reads the progress of the course. By token. */
const waiting = new Map<string, { courseId: string; work: HandInForReview }>();

const sample = (): HandInForReview => ({
  learner: { id: id(1), name: 'Ada Lindqvist', email: null },
  lesson: { id: id(2), title: 'Plan a talk', instructions: 'Plan a talk of ten minutes.' },
  versions: [
    {
      id: id(3),
      number: 1,
      work: { format: 'text', text: 'I start with a question.' },
      handedInAt: FIRST_DAY,
      review: null,
    },
  ],
  canReview: true,
});

const toRow = ({ learner, lesson, versions: [newest] }: HandInForReview): HandInRow => ({
  id: newest.id,
  number: newest.number,
  state: { none: 'waiting', accept: 'accepted', revise: 'revise' }[
    newest.review?.decision ?? 'none'
  ] as HandInRow['state'],
  handedInAt: newest.handedInAt,
  learner,
  lesson: { id: lesson.id, title: lesson.title },
});

function listOf(work: HandInForReview | undefined, url: URL): Answer {
  const query = HandInsQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed');
  }
  const isWaiting = work?.versions[0].review === null;
  const isShown = work && isWaiting === (query.data.show === 'waiting');
  const body: CourseHandIns = {
    items: isShown ? [toRow(work)] : [],
    nextCursor: null,
    assignments: work ? 1 : 0,
  };
  return { status: 200, body };
}

function review(work: HandInForReview, raw: unknown): Answer {
  const body = ReviewHandInBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  if (!work.canReview) {
    return failure('conflict');
  }
  work.versions = [answered(work.versions[0], body.data)];
  work.canReview = false;
  return { status: 200, body: work };
}

const workIn = (token: string, courseId: string): HandInForReview | undefined => {
  const held = waiting.get(token);
  return held?.courseId === courseId ? held.work : undefined;
};

async function answerCourse(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('progress.read')) {
    return failure('forbidden');
  }
  const [, courseId = '', handInId, reviews] = COURSE.exec(url.pathname) ?? [];
  const work = workIn(caller.token, courseId);
  if (handInId === undefined) {
    return listOf(work, url);
  }
  if (work?.versions[0].id !== handInId) {
    return failure('not_found');
  }
  return reviews ? review(work, await readJson(req)) : { status: 200, body: work };
}

export const isHandInsPath = (pathname: string): boolean =>
  COURSE.test(pathname) || pathname === CONTROL_PATH;

/** Answers a trainer, or a test that wants work to wait in a course. */
export async function answerHandIns(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId } = (await readJson(req)) as { courseId: string };
    waiting.set(url.searchParams.get('token') ?? '', { courseId, work: sample() });
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await answerCourse(req, url));
}
