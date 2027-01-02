// A learner's own notes in the mock API: the same paths, statuses and shapes as the real ones
// (apps/api/src/routes/my-notes.ts). Each token has its own, and nobody else reads them.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ChangeNoteBody,
  MAX_NOTES,
  NewNoteBody,
  type LearnerNote,
  type NotePlace,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { withItems, type MockEnrolment } from './courses.ts';
import { personaFailure, readJson, send, whoCalls } from './people.ts';
import { sessionFor } from './sessions.ts';

interface Kept extends Omit<LearnerNote, 'course' | 'lesson'> {
  place: NotePlace;
}

const PATH = /^\/me\/notes(?:\/([^/]+))?$/;
const notes = new Map<string, Map<string, Kept>>();
const notesOf = (token: string): Map<string, Kept> => {
  const known = notes.get(token) ?? new Map<string, Kept>();
  notes.set(token, known);
  return known;
};
const now = (): string => new Date().toISOString();

const enrolmentsOf = (token: string): MockEnrolment[] =>
  withItems(sessionFor(token)?.enrolments ?? []);

/** The course and the lesson as this learner sees them now. */
function namedIn(token: string, { courseId, itemId }: NotePlace) {
  const held = enrolmentsOf(token).find(({ course }) => course.id === courseId);
  if (!held || held.removed) {
    return { course: null, lesson: null };
  }
  const course = { id: courseId, title: held.course.title, isOpen: true };
  if (itemId === undefined) {
    return { course, lesson: { id: null, title: held.course.title } };
  }
  const item = (held.modules ?? [])
    .flatMap(({ items }) => items)
    .find(({ course: one }) => one.id === itemId);
  return { course, lesson: item ? { id: itemId, title: item.course.title } : null };
}

const shown = (token: string, { place, ...note }: Kept): LearnerNote => ({
  ...note,
  ...namedIn(token, place),
});
const ok = (body: unknown): Answer => ({ status: 200, body });

function list(token: string, query: URLSearchParams): Answer {
  const [courseId, itemId] = [query.get('courseId'), query.get('itemId')];
  const items = [...notesOf(token).values()]
    .filter(({ place }) => courseId === null || place.courseId === courseId)
    .filter(({ place }) => courseId === null || (place.itemId ?? null) === itemId)
    .map((note) => shown(token, note));
  return ok({ items });
}

function create(token: string, raw: unknown): Answer {
  const body = NewNoteBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { id, text, atSeconds, ...place } = body.data;
  const mine = notesOf(token);
  const known = mine.get(id);
  if (known) {
    return ok(shown(token, known));
  }
  if (namedIn(token, place).lesson === null) {
    return failure('not_found');
  }
  if (mine.size >= MAX_NOTES) {
    return failure('conflict');
  }
  const note = { id, text, atSeconds, version: 1, createdAt: now(), updatedAt: now(), place };
  mine.set(id, note);
  return ok(shown(token, note));
}

function change(token: string, note: Kept, raw: unknown): Answer {
  const body = ChangeNoteBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { version, ...words } = body.data;
  if (version !== note.version) {
    return failure('conflict');
  }
  const changed = { ...note, ...words, version: version + 1, updatedAt: now() };
  notesOf(token).set(note.id, changed);
  return ok(shown(token, changed));
}

function remove(token: string, note: Kept, query: URLSearchParams): Answer {
  if (Number(query.get('version')) !== note.version) {
    return failure('conflict');
  }
  notesOf(token).delete(note.id);
  return { status: 204, body: null };
}

async function answerOne(
  req: IncomingMessage,
  token: string,
  id: string,
  query: URLSearchParams,
): Promise<Answer> {
  const note = notesOf(token).get(id);
  if (!note) {
    return failure('not_found');
  }
  if (req.method === 'PUT') {
    return change(token, note, await readJson(req));
  }
  return req.method === 'DELETE' ? remove(token, note, query) : ok(shown(token, note));
}

export const isNotesPath = (pathname: string): boolean => PATH.test(pathname);

export async function answerNotes(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return send(res, personaFailure(caller));
  }
  const { token } = caller;
  const id = PATH.exec(url.pathname)?.[1];
  if (id !== undefined) {
    return send(res, await answerOne(req, token, id, url.searchParams));
  }
  send(
    res,
    req.method === 'POST' ? create(token, await readJson(req)) : list(token, url.searchParams),
  );
}
