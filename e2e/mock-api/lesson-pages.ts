import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AddPageBody,
  RestorePageBody,
  SavePageBody,
  type LessonPage,
  type PageDoc,
  type PageVersions,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { PEOPLE } from './personas.ts';

type Version = PageVersions['versions'][number] & { doc: PageDoc };
interface RecordOfPage {
  page: LessonPage;
  writtenAt: string;
  authorName: string | null;
  versions: Version[];
}

const pages = new Map<string, RecordOfPage>();
const root = '/lesson-pages';
const ok = (body: unknown): Answer => ({ status: 200, body });

function add(token: string, actorId: string, body: unknown): Answer {
  const parsed = AddPageBody.safeParse(body);
  if (!parsed.success) {
    return failure('validation_failed');
  }
  const id = randomUUID();
  const page = { id, revision: 1, doc: parsed.data.doc };
  const authorName =
    Object.values(PEOPLE).find((person) => person.id === actorId)?.displayName ?? null;
  pages.set(token + '/' + id, {
    page,
    authorName,
    writtenAt: new Date().toISOString(),
    versions: [],
  });
  return { status: 201, body: { id, revision: 1 } };
}

// Each mock edit represents a separate writing session.
function save(record: RecordOfPage, revision: number, doc: PageDoc): Answer {
  const { page, versions, writtenAt, authorName } = record;
  if (page.doc.book && !doc.book) {
    return failure('validation_failed');
  }
  if (page.revision !== revision) {
    return failure('page_changed');
  }
  versions.unshift({ id: randomUUID(), writtenAt, authorName, doc: page.doc });
  versions.splice(50);
  record.writtenAt = new Date().toISOString();
  record.page = { id: page.id, revision: revision + 1, doc };
  return ok({ id: page.id, revision: revision + 1 });
}

function change(record: RecordOfPage, method: string, body: unknown): Answer {
  if (method === 'GET') {
    return ok(record.page);
  }
  const parsed = SavePageBody.safeParse(body);
  return method === 'PUT' && parsed.success
    ? save(record, parsed.data.revision, parsed.data.doc)
    : failure('validation_failed');
}

function restore(record: RecordOfPage, version: Version, body: unknown): Answer {
  const parsed = RestorePageBody.safeParse(body);
  return parsed.success
    ? save(record, parsed.data.revision, version.doc)
    : failure('validation_failed');
}

function history(record: RecordOfPage, parts: string[], method: string, body: unknown): Answer {
  const [, section, versionId, action] = parts;
  if (section !== 'versions' || parts.length > 4) {
    return failure('not_found');
  }
  if (!versionId && method === 'GET') {
    return ok({ versions: record.versions.map(({ doc: _doc, ...row }) => row) });
  }
  const version = record.versions.find(({ id }) => id === versionId);
  if (!version) {
    return failure('not_found');
  }
  if (!action && method === 'GET') {
    return ok({ doc: version.doc });
  }
  return method === 'POST' && action === 'restore'
    ? restore(record, version, body)
    : failure('not_found');
}

export function lessonPageAnswer(req: IncomingMessage, path: string, body: unknown): Answer {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const method = req.method ?? 'GET';
  if (path === root && method === 'POST') {
    return add(caller.token, caller.actorId, body);
  }
  const parts = path.slice(root.length + 1).split('/');
  const record = pages.get(caller.token + '/' + parts[0]);
  if (!record) {
    return failure('not_found');
  }
  return parts.length === 1 ? change(record, method, body) : history(record, parts, method, body);
}

export const isLessonPagesPath = (path: string) => path === root || path.startsWith(root + '/');

export async function answerLessonPages(req: IncomingMessage, res: ServerResponse, url: URL) {
  const body = await readJson(req).catch(() => undefined);
  send(res, lessonPageAnswer(req, url.pathname, body));
}
