// The work that waits for a trainer in the mock API: the same paths, permission, statuses and shapes
// as the real ones (apps/api/src/routes/hand-ins.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HandInsQuery,
  ReviewHandInBody,
  type CourseHandIns,
  type HandInForReview,
  type HandInRow,
  type PeerReviewForTrainer,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { answered } from './hand-ins.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const COURSE = /^\/progress\/courses\/([^/]+)\/hand-ins(?:\/([^/]+)(\/review)?)?$/;
const CONTROL_PATH = '/__hand-ins/control';
const FIRST_DAY = '2026-12-14T09:00:00.000Z';
const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;

/** The work that waits for whoever reads the progress of the course. By token. */
const waiting = new Map<string, { courseId: string; works: HandInForReview[] }>();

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

const NOTE = { id: id(10), title: 'A short note', instructions: 'Write a note to a colleague.' };

/** What one learner said of a work, or null while they have it and did not send it. */
const reviewBy = (
  last: number,
  name: string,
  said: { good: string; clear: number } | null,
): PeerReviewForTrainer => ({
  id: id(last),
  reviewer: { id: id(last + 100), name, email: null },
  sentAt: said && '2026-12-16T09:00:00.000Z',
  takenAway: false,
  answers: said
    ? [
        { question: 'What is good?', words: said.good },
        { question: 'How clear is it?', points: said.clear },
      ]
    : [],
});

const noteOf = (
  last: number,
  name: string,
  text: string,
  reviews: PeerReviewForTrainer[],
): HandInForReview => ({
  learner: { id: id(last + 100), name, email: null },
  lesson: NOTE,
  versions: [
    {
      id: id(last),
      number: 1,
      work: { format: 'text', text },
      handedInAt: '2026-12-15T09:00:00.000Z',
      review: null,
    },
  ],
  canReview: true,
  peer: { asked: 2, reviews, canTakeAway: true, canGive: false },
});

/** The sample, and the work of two people who review each other. */
const samples = (): HandInForReview[] => [
  sample(),
  noteOf(11, 'Li Wei', 'Dear Sam, thank you for your help with the move last week.', [
    reviewBy(21, 'Amara Okafor', { good: 'It is warm, and it says what for.', clear: 5 }),
    reviewBy(22, 'Ada Lindqvist', { good: 'Short and friendly.', clear: 4 }),
  ]),
  noteOf(12, 'Amara Okafor', 'Dear Jo, your notes helped the whole team.', [
    reviewBy(23, 'Li Wei', { good: 'It names what helped.', clear: 4 }),
    reviewBy(24, 'Ada Lindqvist', null),
  ]),
];

const toRow = ({ learner, lesson, versions: [newest], peer }: HandInForReview): HandInRow => ({
  id: newest.id,
  number: newest.number,
  state: { none: 'waiting', accept: 'accepted', revise: 'revise' }[
    newest.review?.decision ?? 'none'
  ] as HandInRow['state'],
  handedInAt: newest.handedInAt,
  learner,
  lesson: { id: lesson.id, title: lesson.title },
  ...(peer && {
    peer: { asked: peer.asked, got: peer.reviews.filter(({ sentAt }) => sentAt !== null).length },
  }),
});

function listOf(works: readonly HandInForReview[], url: URL): Answer {
  const query = HandInsQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed');
  }
  const isAsked = ({ versions: [newest] }: HandInForReview): boolean =>
    (newest.review === null) === (query.data.show === 'waiting');
  const body: CourseHandIns = {
    items: works.filter(isAsked).map(toRow),
    nextCursor: null,
    assignments: new Set(works.map(({ lesson }) => lesson.id)).size,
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

const worksIn = (token: string, courseId: string): HandInForReview[] => {
  const held = waiting.get(token);
  return held?.courseId === courseId ? held.works : [];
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
  const works = worksIn(caller.token, courseId);
  if (handInId === undefined) {
    return listOf(works, url);
  }
  const work = works.find(({ versions: [newest] }) => newest.id === handInId);
  if (!work) {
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
    const body = (await readJson(req)) as { courseId: string; withReviews?: boolean };
    const works = body.withReviews ? samples() : [sample()];
    waiting.set(url.searchParams.get('token') ?? '', { courseId: body.courseId, works });
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await answerCourse(req, url));
}
