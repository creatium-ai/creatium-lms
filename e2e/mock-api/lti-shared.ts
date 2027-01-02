// The courses that another LMS opens, in the mock API: the same paths, permission and statuses as
// the real ones (apps/api/src/routes/lti-shared-courses.ts). Each access token has its own.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AddLtiSharedCourse,
  ChangeLtiSharedCourse,
  type LtiSharedCourse,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, withId, type Answer } from './answers.ts';
import { toolsAreOff } from './lti-tools.ts';
import { madeOnce } from './made-once.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const PATH = /^\/admin\/lti\/shared-courses(?:\/([^/]+))?$/;
const OURS = 'https://learn.example.org';

const states = new Map<string, LtiSharedCourse[]>();

function listOf(token: string): LtiSharedCourse[] {
  const list = states.get(token) ?? [];
  states.set(token, list);
  return list;
}

function added(token: string, sent: unknown): Answer {
  const body = AddLtiSharedCourse.safeParse(sent);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { name, courseId, addKey } = body.data;
  const course = courseNow(token, courseId);
  if (!course) {
    return failure('not_found');
  }
  if (!course.published) {
    return failure('conflict');
  }
  const list = listOf(token);
  const shared = madeOnce(list, addKey, () => {
    const id = crypto.randomUUID();
    const made: LtiSharedCourse = {
      id,
      name,
      course: { id: courseId, title: course.title },
      otherLms: null,
      sendScores: false,
      ours: {
        loginUrl: `${OURS}/auth/lti/${id}/login`,
        launchUrl: `${OURS}/auth/lti/${id}/launch`,
        jwksUrl: `${OURS}/lti/jwks/${id}`,
      },
      updatedAt: new Date().toISOString(),
    };
    list.push(made);
    return made;
  });
  return { status: 201, body: shared };
}

function changed(shared: LtiSharedCourse, sent: unknown): Answer {
  const body = ChangeLtiSharedCourse.safeParse(sent);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { was, ...fields } = body.data;
  if (was !== undefined && was !== shared.updatedAt) {
    return failure('conflict');
  }
  Object.assign(shared, fields, { updatedAt: new Date().toISOString() });
  return { status: 200, body: shared };
}

function onOne(token: string, id: string, method: string, sent: unknown): Answer {
  const list = listOf(token);
  const shared = list.find((one) => one.id === id);
  if (!shared) {
    return failure('not_found');
  }
  if (method === 'DELETE') {
    list.splice(list.indexOf(shared), 1);
    return { status: 204, body: undefined };
  }
  return changed(shared, sent);
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  if (toolsAreOff(token)) {
    return failure('lti_unavailable');
  }
  const [, id] = PATH.exec(url.pathname) ?? [];
  const method = req.method ?? 'GET';
  const sent = method === 'POST' || method === 'PATCH' ? await readJson(req) : {};
  if (id !== undefined) {
    return withId([id], (sharedId) => onOne(token, sharedId, method, sent));
  }
  return method === 'POST' ? added(token, sent) : { status: 200, body: { items: listOf(token) } };
}

export const isLtiSharedPath = (pathname: string): boolean => PATH.test(pathname);

export async function answerLtiShared(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
