import type { IncomingMessage, ServerResponse } from 'node:http';
import { CatalogEdit, PageQuery, type Course, type CourseCatalog } from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { answerJoining, enter, isJoiningPath, leave, wayOf } from './course-joining.ts';
import { accessOf } from './learning.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { sessionFor, stoppedSession, type Session } from './sessions.ts';

const settings = /^\/courses\/([^/]+)\/catalog$/;
const mine = /^\/me\/catalog(?:\/([^/]+))?$/;
export const isCatalogPath = (path: string) =>
  settings.test(path) || mine.test(path) || isJoiningPath(path);
const ok = (body: unknown): Answer => ({ status: 200, body });
const missing = () => failure('not_found');

// Each journey has its own company. Keep the admin token to read the latest course.
type Listings = Map<string, string>;
const companies = new Map<string, Listings>();
function catalogOf(token: string) {
  const key = keyOf(token);
  const listings = companies.get(key) ?? new Map<string, string>();
  companies.set(key, listings);
  return listings;
}

async function setting(req: IncomingMessage, token: string, id: string): Promise<Answer> {
  if (!permissionsNow(token).includes('enrolments.manage')) {
    return failure('forbidden');
  }
  if (!courseNow(token, id)) {
    return missing();
  }
  const listings = catalogOf(token);
  if (req.method === 'PUT') {
    const edit = CatalogEdit.safeParse(await readJson(req));
    if (!edit.success) {
      return failure('validation_failed');
    }
    if (edit.data.enabled) {
      listings.set(id, token);
    } else {
      listings.delete(id);
    }
  }
  return ok({ enabled: listings.has(id) });
}

function list(token: string, session: Session, offers: Course[], url: URL): Answer {
  const query = PageQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!query.success) {
    return failure('validation_failed');
  }
  const { cursor = '0', limit } = query.data;
  const end = Number(cursor) + limit;
  const open = offers
    .filter(({ id }) => !session.enrolments.some((row) => row.course.id === id))
    .sort((one, other) => one.title.localeCompare(other.title));
  const items = open.slice(Number(cursor), end).map(({ id, title, category, coverPhoto }) => ({
    join: wayOf(token, id),
    id,
    title,
    category,
    coverPhoto,
    // As in the list of their own courses: this API serves learners no uploaded picture.
    coverVersion: null,
  }));
  const nextCursor = open.length > end ? String(end) : null;
  return ok({ items, nextCursor } satisfies CourseCatalog);
}

function join(token: string, session: Session, course?: Course): Answer {
  if (!course) {
    return missing();
  }
  const prior = session.enrolments.find((row) => row.course.id === course.id);
  if (prior) {
    return prior.removed || accessOf(prior).ended ? missing() : ok({ status: 'already_enrolled' });
  }
  return enter(token, course);
}

function offersFor(token: string) {
  const listings = companies.get(keyOf(token));
  return [...(listings ?? [])].flatMap(([key, admin]) => {
    const course = courseNow(admin, key);
    return course?.published ? [course] : [];
  });
}

export function catalogMenu(token: string) {
  return offersFor(token).length ? { hasCatalog: true as const } : {};
}

interface Asked {
  method?: string;
  url: URL;
  id?: string;
}

function learner(token: string, { method, url, id }: Asked): Answer {
  const stopped = stoppedSession(token);
  if (stopped) {
    return personaFailure(stopped);
  }
  const session = sessionFor(token);
  if (!session) {
    return missing();
  }
  const offers = offersFor(token);
  if (!id) {
    return list(token, session, offers, url);
  }
  const course = offers.find((one) => one.id === id);
  if (method === 'DELETE') {
    return course ? leave(token, id) : missing();
  }
  return join(token, session, course);
}

export async function answerCatalog(req: IncomingMessage, res: ServerResponse, url: URL) {
  const who = whoCalls(req);
  if (!('token' in who)) {
    return send(res, personaFailure(who));
  }
  const { token } = who;
  if (isJoiningPath(url.pathname)) {
    const isOffered = (course: string) => catalogOf(token).has(course);
    return send(res, await answerJoining(req, token, url.pathname, isOffered));
  }
  const id = settings.exec(url.pathname)?.[1];
  if (id) {
    return send(res, await setting(req, token, id));
  }
  const course = mine.exec(url.pathname)?.[1];
  const { method } = req;
  const valid = (course ? ['PUT', 'DELETE'] : ['GET']).includes(method ?? '');
  send(res, valid ? learner(token, { method, url, id: course }) : missing());
}
