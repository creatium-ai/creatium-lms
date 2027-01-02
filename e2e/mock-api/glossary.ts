// The glossary routes of the mock API: the same paths, permission, statuses and shapes as the real
// ones (apps/api/src/routes/course-glossary.ts and my-glossary.ts). A course explains nothing until
// a test says so, and each token has its own. The limits are a matter of the real API.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  GlossarySettings,
  NewTermBody,
  SaveTermBody,
  type CourseGlossary,
  type GlossaryTerm,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { withItems } from './courses.ts';
import { accessOf } from './learning.ts';
import { permissionsNow, personaFailure, readJson, send, tokenOf, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

type Kept = Omit<CourseGlossary, 'waitingCount'>;
/** Gives a course a glossary. What is left out is empty, or off. */
export type GlossaryControl = Partial<Kept> & { courseId: string };

const ADMIN = /^\/courses\/([^/]+)\/glossary(?:\/terms(?:\/([^/]+))?(\/decline)?)?$/;
const MINE = /^\/me\/courses\/([^/]+)\/glossary$/;
const CONTROL_PATH = '/__glossary/control';
const EMPTY: Kept = { suggestions: false, terms: [], waiting: [] };

const kept = new Map<string, Kept>();
const keyOf = (token: string, courseId: string) => `${token} ${courseId}`;

const ok = (body: unknown, status = 200): Answer => ({ status, body });
const invalid = () => failure('validation_failed');
const refused = (path: string) => failure('conflict', [{ path, message: 'mock' }]);

const has = (terms: readonly GlossaryTerm[], term: string, but?: string): boolean =>
  terms.some((one) => one.id !== but && one.term.toLowerCase() === term.toLowerCase());
const without = (terms: readonly GlossaryTerm[], id: string) =>
  terms.filter((one) => one.id !== id);
const sorted = (terms: GlossaryTerm[]) => terms.sort((a, b) => a.term.localeCompare(b.term));

interface Place {
  now: Kept;
  save: (change: Partial<Kept>) => void;
}
function placeOf(token: string, courseId: string): Place {
  const key = keyOf(token, courseId);
  const now = kept.get(key) ?? EMPTY;
  return { now, save: (change) => kept.set(key, { ...now, ...change }) };
}

function add({ now, save }: Place, raw: unknown): Answer {
  const body = NewTermBody.safeParse(raw);
  if (!body.success) {
    return invalid();
  }
  if (has(now.terms, body.data.term)) {
    return refused('body.term');
  }
  save({ terms: sorted([...now.terms, body.data]) });
  return ok(body.data, 201);
}

function change({ now, save }: Place, item: GlossaryTerm, raw: unknown): Answer {
  const body = SaveTermBody.safeParse(raw);
  if (!body.success) {
    return invalid();
  }
  const { was: _was, ...words } = body.data;
  if (has(now.terms, words.term, item.id)) {
    return refused('body.term');
  }
  const next = { id: item.id, ...words };
  save({
    terms: sorted([...without(now.terms, item.id), next]),
    waiting: without(now.waiting, item.id),
  });
  return ok(next);
}

async function answerOne(req: IncomingMessage, place: Place, id: string): Promise<Answer> {
  const { now, save } = place;
  const item = [...now.terms, ...now.waiting].find((one) => one.id === id);
  if (!item) {
    return failure('not_found');
  }
  if (req.method === 'PUT') {
    return change(place, item, await readJson(req));
  }
  // Deleting takes an accepted one, and declining one that waits.
  save({ terms: without(now.terms, id), waiting: without(now.waiting, id) });
  return ok(undefined, 204);
}

async function answerWhole(req: IncomingMessage, place: Place): Promise<Answer> {
  const { now, save } = place;
  if (req.method === 'POST') {
    return add(place, await readJson(req));
  }
  if (req.method === 'PUT') {
    const body = GlossarySettings.safeParse(await readJson(req));
    if (!body.success) {
      return invalid();
    }
    save(body.data);
    return ok(body.data);
  }
  return ok({ ...now, waitingCount: now.waiting.length });
}

async function answerAdmin(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  const [, courseId = '', id] = ADMIN.exec(url.pathname) ?? [];
  if (!courseNow(token, courseId)) {
    return failure('not_found');
  }
  const place = placeOf(token, courseId);
  return id === undefined ? answerWhole(req, place) : answerOne(req, place, id);
}

function suggest({ now, save }: Place, raw: unknown): Answer | null {
  const body = NewTermBody.safeParse(raw);
  if (!body.success) {
    return invalid();
  }
  if (!now.suggestions) {
    return refused('suggestions');
  }
  if (has([...now.terms, ...now.waiting], body.data.term)) {
    return refused('body.term');
  }
  save({ waiting: [body.data, ...now.waiting] });
  return null;
}

/** Only for a course the learner has now. */
async function answerMine(req: IncomingMessage, url: URL): Promise<Answer> {
  const token = tokenOf(req);
  const [, courseId = ''] = MINE.exec(url.pathname) ?? [];
  const held = withItems(sessionFor(token)?.enrolments ?? []).find(
    ({ course }) => course.id === courseId,
  );
  if (!held || held.removed || accessOf(held).ended) {
    return failure('not_found');
  }
  const no = req.method === 'POST' && suggest(placeOf(token, courseId), await readJson(req));
  if (no) {
    return no;
  }
  const { suggestions, terms, waiting } = placeOf(token, courseId).now;
  return ok({ suggestions, terms, mine: waiting.map((one) => ({ ...one, declined: false })) });
}

export const isGlossaryPath = (pathname: string): boolean =>
  ADMIN.test(pathname) || MINE.test(pathname) || pathname === CONTROL_PATH;

/** Answers one request about a glossary, or one of a test's control requests. */
export async function answerGlossary(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId, ...given } = (await readJson(req)) as GlossaryControl;
    kept.set(keyOf(url.searchParams.get('token') ?? '', courseId), { ...EMPTY, ...given });
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await (MINE.test(url.pathname) ? answerMine(req, url) : answerAdmin(req, url)));
}
