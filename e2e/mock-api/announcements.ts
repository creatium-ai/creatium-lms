// The announcement routes of the mock API: the same paths, permission, statuses and shapes as the
// real ones (apps/api/src/routes/course-announcements.ts). A course has none until a test says so,
// and each token has its own.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CreateAnnouncementBody,
  EditAnnouncementBody,
  SENDS_ANNOUNCEMENTS,
  type CourseAnnouncement,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { withItems } from './courses.ts';
import { accessOf } from './learning.ts';
import { permissionsNow, personaFailure, readJson, send, tokenOf, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

/** Gives a course so many announcements. */
export interface AnnouncementControl {
  courseId: string;
  count: number;
}

const ADMIN = /^\/courses\/([^/]+)\/announcements(?:\/([^/]+))?$/;
const MINE = /^\/me\/courses\/([^/]+)\/announcements$/;
const CONTROL_PATH = '/__announcements/control';
const DAY = 86_400_000;
const NEWEST = Date.parse('2026-12-14T09:00:00.000Z');
const RECIPIENTS = 12;

const TITLES = ['A new lesson on questions', 'The live session moved to Friday', 'Welcome'];
const TEXT =
  'There is a short lesson on asking open questions, right after the second one.\n\nBring your notes: https://example.test/notes';

const lists = new Map<string, CourseAnnouncement[]>();
const keyOf = (token: string, courseId: string) => `${token} ${courseId}`;
const listOf = (token: string, courseId: string) => lists.get(keyOf(token, courseId)) ?? [];
const keep = (token: string, courseId: string, items: CourseAnnouncement[]) =>
  lists.set(keyOf(token, courseId), items);

const sample = (count: number): CourseAnnouncement[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `a11a11a1-0000-4000-8000-${String(index).padStart(12, '0')}`,
    title: TITLES[index % TITLES.length] ?? '',
    text: TEXT,
    createdAt: new Date(NEWEST - index * DAY).toISOString(),
    editedAt: null,
    sent: null,
  }));

/** The cursor of this mock is how many were read already. */
function pageOf<T>(items: readonly T[], url: URL): Answer {
  const from = Number(url.searchParams.get('cursor') ?? 0);
  const to = from + Number(url.searchParams.get('limit') ?? 25);
  const nextCursor = to < items.length ? String(to) : null;
  return { status: 200, body: { items: items.slice(from, to), nextCursor } };
}

/** A second try with the same id: the saved one when it asks for the same, else a conflict. */
function again(saved: CourseAnnouncement, asked: CreateAnnouncementBody): Answer {
  const sameWords = saved.title === asked.title && saved.text === asked.text;
  return sameWords && (saved.sent !== null) === asked.notify
    ? { status: 201, body: saved }
    : failure('conflict', [{ path: 'body.id', message: 'Already used' }]);
}

function add(token: string, courseId: string, raw: unknown): Answer {
  const body = CreateAnnouncementBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { id, title, text, notify } = body.data;
  const held = permissionsNow(token);
  if (notify && !SENDS_ANNOUNCEMENTS.every((one) => held.includes(one))) {
    return failure('forbidden');
  }
  const before = listOf(token, courseId);
  const same = before.find((item) => item.id === id);
  if (same) {
    return again(same, body.data);
  }
  if (notify && !courseNow(token, courseId)?.published) {
    return failure('conflict');
  }
  const createdAt = new Date().toISOString();
  const sent = notify ? { at: createdAt, recipients: RECIPIENTS, opened: 0 } : null;
  const added = { id, title, text, createdAt, editedAt: null, sent };
  keep(token, courseId, [added, ...before]);
  return { status: 201, body: added };
}

function change(token: string, courseId: string, item: CourseAnnouncement, raw: unknown): Answer {
  const body = EditAnnouncementBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { was, ...words } = body.data;
  if (was.title !== item.title || was.text !== item.text) {
    return failure('conflict');
  }
  const changed = { ...item, ...words, editedAt: new Date().toISOString() };
  const items = listOf(token, courseId).map((one) => (one.id === item.id ? changed : one));
  keep(token, courseId, items);
  return { status: 200, body: changed };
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
  const items = listOf(token, courseId);
  if (id === undefined) {
    return req.method === 'POST' ? add(token, courseId, await readJson(req)) : pageOf(items, url);
  }
  const item = items.find((one) => one.id === id);
  if (!item) {
    return failure('not_found');
  }
  if (req.method === 'PUT') {
    return change(token, courseId, item, await readJson(req));
  }
  keep(
    token,
    courseId,
    items.filter((one) => one !== item),
  );
  return { status: 204, body: undefined };
}

/** Only for a course the learner has now. */
function answerMine(req: IncomingMessage, url: URL): Answer {
  const token = tokenOf(req);
  const [, courseId = ''] = MINE.exec(url.pathname) ?? [];
  const held = withItems(sessionFor(token)?.enrolments ?? []).find(
    ({ course }) => course.id === courseId,
  );
  if (!held || held.removed || accessOf(held).ended) {
    return failure('not_found');
  }
  const items = listOf(token, courseId).map(({ id, title, text, createdAt }) => ({
    id,
    title,
    text,
    createdAt,
  }));
  return pageOf(items, url);
}

export const isAnnouncementsPath = (pathname: string): boolean =>
  ADMIN.test(pathname) || MINE.test(pathname) || pathname === CONTROL_PATH;

/** Answers one request about announcements, or one of a test's control requests. */
export async function answerAnnouncements(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId, count } = (await readJson(req)) as AnnouncementControl;
    keep(url.searchParams.get('token') ?? '', courseId, sample(count));
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, MINE.test(url.pathname) ? answerMine(req, url) : await answerAdmin(req, url));
}
