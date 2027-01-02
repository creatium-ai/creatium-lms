// The requests of the people who report to somebody, and the setting that sends them there.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AnswerTeamRequestBody,
  CourseRequestSettings,
  type TeamRequests,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { askerOf, settle, waitingIn } from './course-joining.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { isForManager, isManager, letManagersAnswer, managersAnswer } from './team-managers.ts';

const SETTING = '/admin/course-requests';
const MINE = /^\/me\/team-requests(?:\/([^/]+)\/answer)?$/;
export const isTeamRequestPath = (path: string): boolean => path === SETTING || MINE.test(path);

const ok = (body: unknown): Answer => ({ status: 200, body });

async function setting(req: IncomingMessage, token: string): Promise<Answer> {
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  if (req.method === 'PUT') {
    const body = CourseRequestSettings.safeParse(await readJson(req));
    if (!body.success) {
      return failure('validation_failed');
    }
    letManagersAnswer(token, body.data.managersAnswer);
  }
  return ok({ managersAnswer: managersAnswer(token) } satisfies CourseRequestSettings);
}

const forThem = (token: string) =>
  isManager(token) ? waitingIn(token).filter(({ request }) => isForManager(request.token)) : [];

function list(token: string): Answer {
  const requests = forThem(token).flatMap(({ courseId, request }) => {
    const person = askerOf(request);
    const course = courseNow(token, courseId)?.title;
    return person && course !== undefined
      ? [
          {
            id: request.id,
            name: person.displayName,
            email: person.email,
            course,
            since: request.since,
          },
        ]
      : [];
  });
  return ok({ total: requests.length, requests } satisfies TeamRequests);
}

async function answer(req: IncomingMessage, token: string, id: string): Promise<Answer> {
  const given = AnswerTeamRequestBody.safeParse(await readJson(req));
  if (!given.success) {
    return failure('validation_failed');
  }
  const found = forThem(token).find(({ request }) => request.id === id);
  const course = found && courseNow(token, found.courseId);
  return course
    ? ok({ status: settle(found.joining, course, found.request, given.data.approve) })
    : failure('not_found');
}

export async function answerTeamRequests(req: IncomingMessage, res: ServerResponse, url: URL) {
  const who = whoCalls(req);
  if (!('token' in who)) {
    return send(res, personaFailure(who));
  }
  const { token } = who;
  if (url.pathname === SETTING) {
    return send(res, await setting(req, token));
  }
  const id = MINE.exec(url.pathname)?.[1];
  return send(res, id ? await answer(req, token, id) : list(token));
}
