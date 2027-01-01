// The wiki routes of the mock API: the same paths, permission, statuses and shapes as the real
// ones (apps/api/src/routes/course-wiki.ts). The page itself is saved by lesson-pages.ts. What a
// learner reads is given by a test, since each token has its own data.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CourseWiki, PageDoc } from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { withItems } from './courses.ts';
import { accessOf } from './learning.ts';
import { emptyPage, pageNow } from './lesson-pages.ts';
import { permissionsNow, personaFailure, readJson, send, tokenOf, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

/** Gives a learner's course a wiki with these words. */
export interface WikiControl {
  courseId: string;
  doc: PageDoc;
}

const ADMIN = /^\/courses\/([^/]+)\/wiki$/;
const MINE = /^\/me\/courses\/([^/]+)\/wiki$/;
const CONTROL_PATH = '/__wiki/control';
const EDITED_AT = '2026-12-14T09:00:00.000Z';

const pageIds = new Map<string, string>();
const docs = new Map<string, PageDoc>();
const keyOf = (token: string, courseId: string) => `${token} ${courseId}`;
const ok = (body: unknown): Answer => ({ status: 200, body });

function cardOf(token: string, pageId: string | undefined): CourseWiki {
  const now = pageId === undefined ? undefined : pageNow(token, pageId);
  if (!now) {
    return { page: null };
  }
  const { page, writtenAt: editedAt, authorName: editedBy } = now;
  return { page: { id: page.id, isEmpty: page.doc.content.length === 0, editedAt, editedBy } };
}

function answerAdmin(req: IncomingMessage, courseId: string): Answer {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token, actorId } = caller;
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  if (!courseNow(token, courseId)) {
    return failure('not_found');
  }
  const key = keyOf(token, courseId);
  if (req.method === 'POST' && !pageIds.has(key)) {
    pageIds.set(key, emptyPage(token, actorId));
  }
  return ok(cardOf(token, pageIds.get(key)));
}

/** Only for a course the learner has now. */
function answerMine(token: string, courseId: string): Answer {
  const held = withItems(sessionFor(token)?.enrolments ?? []).find(
    ({ course }) => course.id === courseId,
  );
  if (!held || held.removed || accessOf(held).ended) {
    return failure('not_found');
  }
  const doc = docs.get(keyOf(token, courseId));
  return ok({ page: doc ? { doc, editedAt: EDITED_AT } : null });
}

export const isWikiPath = (pathname: string): boolean =>
  ADMIN.test(pathname) || MINE.test(pathname) || pathname === CONTROL_PATH;

/** Answers one request about a wiki, or one of a test's control requests. */
export async function answerWiki(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId, doc } = (await readJson(req)) as WikiControl;
    docs.set(keyOf(url.searchParams.get('token') ?? '', courseId), doc);
    return send(res, ok({ status: 'ok' }));
  }
  const mine = MINE.exec(url.pathname);
  const [, courseId = ''] = mine ?? ADMIN.exec(url.pathname) ?? [];
  send(res, mine ? answerMine(tokenOf(req), courseId) : answerAdmin(req, courseId));
}
