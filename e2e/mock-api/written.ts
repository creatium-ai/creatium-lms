import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AddPageBody, SavePageBody, PageParams, type LessonPage } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const pages = new Map<string, Map<string, LessonPage>>();

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const mine = pages.get(caller.token) ?? new Map<string, LessonPage>();
  pages.set(caller.token, mine);
  if (req.method === 'POST' && url.pathname === '/lesson-pages') {
    const body = AddPageBody.safeParse(await readJson(req));
    if (!body.success) {
      return failure('validation_failed');
    }
    const saved = { id: randomUUID(), revision: 1 };
    mine.set(saved.id, { ...saved, doc: body.data.doc });
    return { status: 201, body: saved };
  }
  const params = PageParams.safeParse({ pageId: url.pathname.slice('/lesson-pages/'.length) });
  const page = params.success ? mine.get(params.data.pageId) : undefined;
  if (!page) {
    return failure('not_found');
  }
  if (req.method === 'GET') {
    return { status: 200, body: page };
  }
  return save(mine, page, await readJson(req));
}
function save(mine: Map<string, LessonPage>, page: LessonPage, data: unknown): Answer {
  const body = SavePageBody.safeParse(data);
  if (!body.success || (page.doc.book && !body.data.doc.book)) {
    return failure('validation_failed');
  }
  if (body.data.revision !== page.revision) {
    return failure('page_changed');
  }
  const saved = { id: page.id, revision: page.revision + 1 };
  mine.set(page.id, { ...saved, doc: body.data.doc });
  return { status: 200, body: saved };
}
export const isWrittenPath = (pathname: string): boolean => /^\/lesson-pages(\/|$)/.test(pathname);
export async function answerWritten(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
