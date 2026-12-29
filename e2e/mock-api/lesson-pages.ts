// The pages people write: the same paths, statuses and error codes as the real API, which alone
// checks the words with care. Each access token has pages of its own, so tests do not see each other.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddPageBody, LessonPage, SavedPage, SavePageBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

type Pages = Map<string, LessonPage>;

const ROOT = '/lesson-pages';
const ONE = /^\/lesson-pages\/([^/]+)$/;
const CREATED = 201;
const pagesByToken = new Map<string, Pages>();

function pagesOf(token: string): Pages {
  const pages: Pages = pagesByToken.get(token) ?? new Map();
  pagesByToken.set(token, pages);
  return pages;
}

function keep(pages: Pages, page: LessonPage): SavedPage {
  pages.set(page.id, page);
  return { id: page.id, revision: page.revision };
}

function save(pages: Pages, page: LessonPage, { revision, doc }: SavePageBody): Answer {
  // A plain page cannot replace a book.
  if (page.doc.book && !doc.book) {
    return failure('validation_failed');
  }
  return revision === page.revision
    ? { status: 200, body: keep(pages, { ...page, revision: revision + 1, doc }) }
    : failure('page_changed');
}

/** One page: it is read, or saved over the revision that was seen. */
async function answerOne(req: IncomingMessage, pages: Pages, id: string): Promise<Answer> {
  const page = pages.get(id);
  if (!page) {
    return failure('not_found');
  }
  return req.method === 'PUT'
    ? save(pages, page, (await readJson(req)) as SavePageBody)
    : { status: 200, body: page };
}

async function answer(req: IncomingMessage, { pathname }: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const pages = pagesOf(caller.token);
  const id = ONE.exec(pathname)?.[1];
  if (id !== undefined) {
    return answerOne(req, pages, id);
  }
  const { doc } = (await readJson(req)) as AddPageBody;
  return { status: CREATED, body: keep(pages, { id: randomUUID(), revision: 1, doc }) };
}

export const isLessonPagesPath = (pathname: string): boolean =>
  pathname === ROOT || ONE.test(pathname);

export async function answerLessonPages(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
