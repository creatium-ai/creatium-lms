// The work that waits for a trainer in the mock API: the same paths, permission, statuses and shapes
// as the real ones (apps/api/src/routes/hand-ins.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HandInsQuery,
  ReviewHandInBody,
  type CourseHandIns,
  type HandInForReview,
  type HandInRow,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { answered } from './hand-ins.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const COURSE = /^\/progress\/courses\/([^/]+)\/hand-ins(?:\/([^/]+)(\/review)?)?$/;
const CONTROL_PATH = '/__hand-ins/control';
const FIRST_DAY = '2026-12-14T09:00:00.000Z';
const id = (last: number): string => `6e6e6e6e-0000-4000-8000-${String(last).padStart(12, '0')}`;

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
