import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CatalogEdit,
  CatalogQuery,
  JoinByCode,
  JoinCodeRenewal,
  joinCodeOf,
  type CatalogSettings,
  type Course,
  type CourseCatalog,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { accessOf } from './learning.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { sessionFor, stoppedSession, type Session } from './sessions.ts';

const settings = /^\/courses\/([^/]+)\/catalog(\/code)?$/;
const mine = /^\/me\/catalog(?:\/([^/]+))?$/;
export const isCatalogPath = (path: string) => settings.test(path) || mine.test(path);
const ok = (body: unknown): Answer => ({ status: 200, body });
const missing = () => failure('not_found');

// Each journey has its own company. Keep the admin token to read the latest course.
interface Listing {
  admin: string;
  set: CatalogSettings;
}
type Listings = Map<string, Listing>;
const companies = new Map<string, Listings>();
function catalogOf(token: string) {
  const key = keyOf(token);
  const listings = companies.get(key) ?? new Map<string, Listing>();
  companies.set(key, listings);
  return listings;
}

const OFF: CatalogSettings = { enabled: false };
/** One after the other, so a journey can tell a new code from the old one. */
let made = 0;
const newCode = () => `MKCD${String((made += 1) + 2221).replace(/[01]/g, '9')}`;
const isOpen = ({ set }: Listing) =>
  set.code !== undefined && (set.code.until === null || Date.parse(set.code.until) > Date.now());

function changed(now: CatalogSettings, body: unknown): CatalogSettings | null {
  const edit = CatalogEdit.safeParse(body);
  if (!edit.success) {
    return null;
  }
  const { enabled, code } = edit.data;
  return code ? { enabled, code: { ...code, text: now.code?.text ?? newCode() } } : { enabled };
}

function renewed(now: CatalogSettings, body: unknown): Answer | CatalogSettings {
  const asked = JoinCodeRenewal.safeParse(body);
  return asked.success && now.code?.text === asked.data.was
    ? { ...now, code: { ...now.code, text: newCode() } }
    : failure('conflict');
}

async function setting(req: IncomingMessage, token: string, id: string, isCode: boolean) {
  if (!permissionsNow(token).includes('enrolments.manage')) {
    return failure('forbidden');
  }
  if (!courseNow(token, id)) {
    return missing();
  }
  const listings = catalogOf(token);
  const now = listings.get(id)?.set ?? OFF;
  if (req.method === 'GET') {
    return ok(now);
  }
  const body = await readJson(req);
  const next = isCode ? renewed(now, body) : changed(now, body);
  if (next === null) {
    return failure('validation_failed');
  }
  if ('status' in next) {
    return next;
  }
  listings.set(id, { admin: token, set: next });
  return ok(next);
}

/** As the API: a caller that does not ask for codes hears nothing of them. */
function list(session: Session, offers: Offer[], url: URL): Answer {
  const query = CatalogQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed');
  }
  const { cursor = '0', limit, codes } = query.data;
  const end = Number(cursor) + limit;
  const open = offers
    .filter(({ set }) => set.enabled || (codes && set.code?.listed))
    .filter(({ course }) => !session.enrolments.some((row) => row.course.id === course.id))
    .sort((one, other) => one.course.title.localeCompare(other.course.title));
  const items = open.slice(Number(cursor), end).map(({ course, set }) => ({
    id: course.id,
    title: course.title,
    category: course.category,
    coverPhoto: course.coverPhoto,
    // As in the list of their own courses: this API serves learners no uploaded picture.
    coverVersion: null,
    ...(!set.enabled && { needsCode: true as const }),
  }));
  const nextCursor = open.length > end ? String(end) : null;
  const hasCodes = codes && offers.some(({ set }) => set.code) && { hasCodes: true as const };
  return ok({ items, nextCursor, ...hasCodes } satisfies CourseCatalog);
}

function join(session: Session, course?: Course): Answer {
  if (!course) {
    return missing();
  }
  const prior = session.enrolments.find((row) => row.course.id === course.id);
  if (prior) {
    return prior.removed || accessOf(prior).ended ? missing() : ok({ status: 'already_enrolled' });
  }
  const { id, title, description, published, content } = course;
  session.enrolments.unshift({
    enrolmentId: randomUUID(),
    enrolledAt: new Date().toISOString(),
    course: { id, title, description, published, content },
    removed: false,
    completedAt: null,
    dueAt: null,
    attempt: null,
  });
  return ok({ status: 'joined' });
}

interface Offer {
  course: Course;
  set: CatalogSettings;
}

function offersFor(token: string): Offer[] {
  const listings = companies.get(keyOf(token));
  return [...(listings ?? [])].flatMap(([id, listing]) => {
    const course = courseNow(listing.admin, id);
    const opens = listing.set.enabled || isOpen(listing);
    return opens && course?.published ? [{ course, set: listing.set }] : [];
  });
}

function joinByCode(session: Session, offers: Offer[], body: unknown): Answer {
  const asked = JoinByCode.safeParse(body);
  if (!asked.success) {
    return failure('validation_failed');
  }
  const code = joinCodeOf(asked.data.code);
  const course = offers.find(({ set }) => code && set.code?.text === code)?.course;
  if (!course || (asked.data.courseId ?? course.id) !== course.id) {
    return missing();
  }
  const answer = join(session, course);
  return answer.status === 200 ? ok({ ...(answer.body as object), courseId: course.id }) : answer;
}

export function catalogMenu(token: string) {
  return offersFor(token).length ? { hasCatalog: true as const } : {};
}

interface Asked {
  req: IncomingMessage;
  url: URL;
  id?: string;
}

async function learner(token: string, { req, url, id }: Asked): Promise<Answer> {
  const stopped = stoppedSession(token);
  if (stopped) {
    return personaFailure(stopped);
  }
  const session = sessionFor(token);
  if (!session) {
    return missing();
  }
  const offers = offersFor(token);
  if (id === CODE) {
    return joinByCode(session, offers, await readJson(req));
  }
  return id
    ? join(session, offers.find(({ course, set }) => set.enabled && course.id === id)?.course)
    : list(session, offers, url);
}

const CODE = 'code';
function methodOf(id?: string): string {
  if (id === CODE) {
    return 'POST';
  }
  return id ? 'PUT' : 'GET';
}

export async function answerCatalog(req: IncomingMessage, res: ServerResponse, url: URL) {
  const who = whoCalls(req);
  if (!('token' in who)) {
    return send(res, personaFailure(who));
  }
  const [, id, isCode] = settings.exec(url.pathname) ?? [];
  if (id) {
    return send(res, await setting(req, who.token, id, isCode !== undefined));
  }
  const course = mine.exec(url.pathname)?.[1];
  const valid = req.method === methodOf(course);
  send(res, valid ? await learner(who.token, { req, url, id: course }) : missing());
}
