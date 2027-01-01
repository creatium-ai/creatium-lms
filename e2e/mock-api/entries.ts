// The entries of collections in the mock API: the same paths, permission, statuses and shapes as
// the real ones (apps/api/src/routes/my-entries.ts and course-entries.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  AddEntryBody,
  ApproveEntryBody,
  ChangeEntryBody,
  checkAnswers,
  CourseEntriesQuery,
  MyEntriesQuery,
  type CollectionContent,
  type CollectionEntry,
  type CourseEntry,
  type EntryAnswers,
  type ShownAnswer,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { withItems, type MockEnrolment } from './courses.ts';
import {
  complete,
  courseRefusal,
  NOT_FOUND,
  NOT_VALID,
  ok as told,
  refuse,
  type Answer as LearnerAnswer,
} from './learning.ts';
import { GROUP_LESSON, LESSON_GROUPS } from './module-courses.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import type { Session } from './sessions.ts';

const COURSE = /^\/courses\/([^/]+)\/entries(?:\/([^/]+)(\/approve)?)?$/;
const CONTROL_PATH = '/__entries/control';
const FIRST_DAY = '2026-12-14T09:00:00.000Z';
const id = (last: number): string => `7f7f7f7f-0000-4000-8000-${String(last).padStart(12, '0')}`;

const hasWords = ({ answers }: { answers: readonly ShownAnswer[] }, search = ''): boolean =>
  answers.some(({ value }) => value.toLowerCase().includes(search.toLowerCase()));

// By attempt, the newest first.
const lists = new Map<string, CollectionEntry[]>();

interface Held {
  item: MockEnrolment;
  form: CollectionContent;
}

/** The collection of an attempt, or why it cannot be read. */
function heldIn(session: Session, attemptId: string): Held | { refused: LearnerAnswer } {
  const item = withItems(session.enrolments).find((one) => one.attempt?.attemptId === attemptId);
  const refused = courseRefusal(item);
  const form = item?.course.content;
  return refused || !item || form?.kind !== 'collection'
    ? { refused: refused ?? NOT_FOUND }
    : { item, form };
}

const answersOf = (form: CollectionContent, given: EntryAnswers): ShownAnswer[] | null => {
  const checked = checkAnswers(form.fields, given);
  return checked.ok
    ? checked.answers.map((answer) => ({
        ...answer,
        type: form.fields.find((field) => field.id === answer.fieldId)?.type ?? 'short_text',
      }))
    : null;
};

/** Somebody else of the course was here first. */
function firstOf({ fields: [field] }: CollectionContent): CollectionEntry[] {
  const { id: fieldId, label, type } = field!;
  const answers = [{ fieldId, label, type, value: 'Marigold' }];
  const times = { addedAt: FIRST_DAY, changedAt: FIRST_DAY };
  return [{ id: id(1), person: 'Ada Lindqvist', answers, ...times }];
}

function listOf(attemptId: string, form: CollectionContent): CollectionEntry[] {
  const known = lists.get(attemptId);
  const list = known ?? firstOf(form);
  lists.set(attemptId, list);
  return list;
}

/** The learner is in the first group, and whoever was here before in the second. */
const isOfGroup = ({ mine }: CollectionEntry, group?: string): boolean =>
  group === undefined || group === LESSON_GROUPS[mine ? 0 : 1]?.id;

const countedOf = (list: readonly CollectionEntry[]): number =>
  list.filter(({ mine, waiting }) => mine && !waiting).length;

function settle({ item, form }: Held, list: readonly CollectionEntry[]): void {
  if (item.attempt && countedOf(list) >= form.entriesNeeded) {
    complete(item, item.attempt, new Date().toISOString());
  }
}

/** Reads the list of a collection, or adds to it. */
export function answerMyEntries(
  session: Session,
  attemptId: string,
  sent: { query: URLSearchParams } | { body: unknown },
): LearnerAnswer {
  const held = heldIn(session, attemptId);
  if ('refused' in held) {
    return held.refused;
  }
  const list = listOf(attemptId, held.form);
  if ('query' in sent) {
    const query = MyEntriesQuery.safeParse(Object.fromEntries(sent.query));
    return query.success
      ? told({
          items: list.filter(
            (entry) => hasWords(entry, query.data.search) && isOfGroup(entry, query.data.group),
          ),
          nextCursor: null,
          counted: countedOf(list),
          ...(held.item.course.id === GROUP_LESSON && {
            groups: { mode: 'visible', setId: id(5), items: LESSON_GROUPS },
          }),
        })
      : NOT_VALID;
  }
  const body = AddEntryBody.safeParse(sent.body);
  const answers = body.success ? answersOf(held.form, body.data.answers) : null;
  if (!body.success || !answers) {
    return NOT_VALID;
  }
  const now = new Date().toISOString();
  const entry: CollectionEntry = {
    id: body.data.id,
    person: session.displayName,
    answers,
    addedAt: now,
    changedAt: now,
    mine: true,
    ...(held.form.approval && { waiting: true }),
  };
  const next = [entry, ...list.filter((one) => one.id !== entry.id)];
  lists.set(attemptId, next);
  settle(held, next);
  return told(entry);
}

/** Changes one of the learner's own, or removes it when nothing is sent. */
export function answerMyEntry(
  session: Session,
  attemptId: string,
  entryId: string,
  sent?: { body: unknown },
): LearnerAnswer {
  const held = heldIn(session, attemptId);
  if ('refused' in held) {
    return held.refused;
  }
  const list = listOf(attemptId, held.form);
  const own = list.find((entry) => entry.id === entryId && entry.mine);
  if (!own) {
    return NOT_FOUND;
  }
  if (!sent) {
    lists.set(
      attemptId,
      list.filter((entry) => entry !== own),
    );
    return told(null);
  }
  const body = ChangeEntryBody.safeParse(sent.body);
  const answers = body.success ? answersOf(held.form, body.data.answers) : null;
  if (!body.success || !answers) {
    return NOT_VALID;
  }
  if (body.data.was !== own.changedAt) {
    return refuse(409, 'conflict');
  }
  Object.assign(own, { answers, changedAt: new Date().toISOString() });
  return told(own);
}

/** What waits in the courses of whoever looks after them. By token. */
const waiting = new Map<string, { courseId: string; entries: CourseEntry[] }>();

const sample = (): CourseEntry => ({
  id: id(2),
  person: 'Ada Lindqvist',
  answers: [{ fieldId: id(3), label: 'Plant', type: 'short_text', value: 'Foxglove' }],
  addedAt: FIRST_DAY,
  changedAt: FIRST_DAY,
  waiting: true,
  lesson: { id: id(4), title: 'Plants we know' },
});

function listIn(entries: readonly CourseEntry[], url: URL): Answer {
  const query = CourseEntriesQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed');
  }
  const { show, search } = query.data;
  const items = entries.filter(
    (entry) => (entry.waiting === true) === (show === 'waiting') && hasWords(entry, search),
  );
  return { status: 200, body: { items, nextCursor: null, canChange: true } };
}

function approve(entry: CourseEntry, raw: unknown): Answer {
  const body = ApproveEntryBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  if (body.data.was !== entry.changedAt) {
    return failure('conflict');
  }
  delete entry.waiting;
  return { status: 200, body: entry };
}

const isPublished = (token: string, courseId: string): boolean =>
  courseNow(token, courseId)?.published === true;

/** Lets an entry in. A draft lets nothing in, as nobody would see it. */
async function approveIn(
  req: IncomingMessage,
  entry: CourseEntry,
  isOpen: boolean,
): Promise<Answer> {
  return isOpen ? approve(entry, await readJson(req)) : failure('course_not_published');
}

async function answerCourse(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const permissions = permissionsNow(caller.token);
  if (!['courses.manage', 'progress.read'].every((one) => permissions.includes(one))) {
    return failure('forbidden');
  }
  const [, courseId = '', entryId, approves] = COURSE.exec(url.pathname) ?? [];
  const known = waiting.get(caller.token);
  const entries = known?.courseId === courseId ? known.entries : [];
  if (entryId === undefined) {
    return listIn(entries, url);
  }
  const entry = entries.find((one) => one.id === entryId);
  if (!entry) {
    return failure('not_found');
  }
  if (approves) {
    return approveIn(req, entry, isPublished(caller.token, courseId));
  }
  entries.splice(entries.indexOf(entry), 1);
  return { status: 204, body: null };
}

export const isEntriesPath = (pathname: string): boolean =>
  COURSE.test(pathname) || pathname === CONTROL_PATH;

/** Answers an author, or a test that wants an entry to wait in a course. */
export async function answerEntries(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL_PATH) {
    const { courseId } = (await readJson(req)) as { courseId: string };
    waiting.set(url.searchParams.get('token') ?? '', { courseId, entries: [sample()] });
    return send(res, { status: 200, body: { status: 'ok' } });
  }
  send(res, await answerCourse(req, url));
}
