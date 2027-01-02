import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  AnswerRequestsBody,
  JoinRulesEdit,
  MAX_ASKED_COURSES,
  type AskedCourses,
  type Course,
  type CourseRequests,
  type JoinRules,
  type OfferState,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, readJson } from './people.ts';
import { PEOPLE } from './personas.ts';
import { sessionFor } from './sessions.ts';

const ok = (body: unknown): Answer => ({ status: 200, body });

interface Request {
  id: string;
  /** Of the learner, whose course it will be. */
  token: string;
  since: string;
  waits: boolean;
}
interface Joining {
  rules: JoinRules;
  requests: Request[];
  /** The learners who joined, or were let in. */
  holders: Set<string>;
}

interface Person {
  id: string;
  displayName: string | null;
  email: string;
}

// For each company and course, as the listings are.
const courses = new Map<string, Joining>();
function joiningOf(token: string, courseId: string): Joining {
  const key = `${keyOf(token)} ${courseId}`;
  const joining = courses.get(key) ?? {
    rules: { askFirst: false, places: null },
    requests: [],
    holders: new Set<string>(),
  };
  courses.set(key, joining);
  return joining;
}

const isFull = ({ rules, holders }: Joining) =>
  rules.places !== null && holders.size >= rules.places;

function give(joining: Joining, token: string, course: Course): void {
  const { id, title, description, published, content } = course;
  joining.requests = joining.requests.filter((one) => one.token !== token);
  joining.holders.add(token);
  sessionFor(token)?.enrolments.unshift({
    enrolmentId: randomUUID(),
    enrolledAt: new Date().toISOString(),
    course: { id, title, description, published, content },
    removed: false,
    completedAt: null,
    dueAt: null,
    attempt: null,
  });
}

function fill(joining: Joining, course: Course): void {
  while (!isFull(joining)) {
    const next = joining.requests.find(({ waits }) => waits);
    if (!next) {
      return;
    }
    give(joining, next.token, course);
  }
}

/** What the learner's button says. Nothing for a course they can just join. */
export function wayOf(token: string, courseId: string): OfferState | undefined {
  const joining = joiningOf(token, courseId);
  const asked = joining.requests.find((one) => one.token === token);
  if (asked) {
    return asked.waits ? 'waitlisted' : 'requested';
  }
  if (joining.rules.askFirst) {
    return 'ask';
  }
  return isFull(joining) ? 'waitlist' : undefined;
}

export function enter(token: string, course: Course): Answer {
  const joining = joiningOf(token, course.id);
  const way = wayOf(token, course.id);
  if (way === undefined) {
    give(joining, token, course);
    return ok({ status: 'joined' });
  }
  if (way === 'ask' || way === 'waitlist') {
    const since = new Date().toISOString();
    joining.requests.push({ id: randomUUID(), token, since, waits: way === 'waitlist' });
  }
  return ok({ status: wayOf(token, course.id) });
}

export function leave(token: string, courseId: string): Answer {
  const joining = joiningOf(token, courseId);
  joining.requests = joining.requests.filter((one) => one.token !== token);
  const join = wayOf(token, courseId);
  return ok({ status: 'taken_back', ...(join && { join }) });
}

const rulesNow = (joining: Joining, offered: boolean) => ({
  ...joining.rules,
  offered,
  taken: joining.holders.size,
});

function listOf({ requests }: Joining, waits: boolean) {
  const people = requests
    .filter((one) => one.waits === waits)
    .flatMap(({ id, token, since }) => {
      const person = PEOPLE[token.replace(/~.*$/, '') as keyof typeof PEOPLE] as Person | undefined;
      return person
        ? [{ id, userId: person.id, name: person.displayName, email: person.email, since }]
        : [];
    });
  return { total: people.length, people };
}

async function change(req: IncomingMessage, joining: Joining, course: Course, offered: boolean) {
  const edit = JoinRulesEdit.safeParse(await readJson(req));
  if (!edit.success) {
    return failure('validation_failed');
  }
  joining.rules = { askFirst: edit.data.askFirst, places: edit.data.places };
  fill(joining, course);
  return ok(rulesNow(joining, offered));
}

async function answer(req: IncomingMessage, joining: Joining, course: Course) {
  const given = AnswerRequestsBody.safeParse(await readJson(req));
  if (!given.success) {
    return failure('validation_failed');
  }
  const { ids, from, approve } = given.data;
  const waits = from === 'waitlist';
  const about = joining.requests.filter((one) => ids.includes(one.id) && one.waits === waits);
  const done = { enrolled: 0, waitlisted: 0, declined: 0, gone: ids.length - about.length };
  for (const request of about) {
    if (!approve) {
      joining.requests = joining.requests.filter((one) => one !== request);
      done.declined += 1;
    } else if (waits || !isFull(joining)) {
      give(joining, request.token, course);
      done.enrolled += 1;
    } else {
      request.waits = true;
      done.waitlisted += 1;
    }
  }
  return ok(done);
}

const PATH = /^\/courses\/([^/]+)\/(join-rules|join-requests|join-requests\/answer)$/;
const ASKED = '/courses/join-requests';
export const isJoiningPath = (path: string) => path === ASKED || PATH.test(path);

/** Every course of the company that somebody asks for. */
function askedCourses(token: string): AskedCourses {
  const company = `${keyOf(token)} `;
  const found = [...courses].flatMap(([key, joining]) => {
    const course = key.startsWith(company) ? courseNow(token, key.slice(company.length)) : null;
    const requests = listOf(joining, false).total;
    return course && requests > 0 ? [{ id: course.id, title: course.title, requests }] : [];
  });
  const shown = found.slice(0, MAX_ASKED_COURSES);
  return { courses: shown, more: found.length - shown.length };
}

/** The settings of a course, and the requests for it, for someone who may enroll people. */
export async function answerJoining(
  req: IncomingMessage,
  token: string,
  path: string,
  isOffered: (courseId: string) => boolean,
): Promise<Answer> {
  const [, id, what] = PATH.exec(path) ?? [];
  if (!permissionsNow(token).includes('enrolments.manage')) {
    return failure('forbidden');
  }
  if (path === ASKED) {
    return ok(askedCourses(token));
  }
  const course = courseNow(token, id);
  if (!course) {
    return failure('not_found');
  }
  const joining = joiningOf(token, id);
  const offered = isOffered(id);
  switch (`${req.method} ${what}`) {
    case 'PUT join-rules':
      return change(req, joining, course, offered);
    case 'POST join-requests/answer':
      return answer(req, joining, course);
    case 'GET join-rules':
      return ok(rulesNow(joining, offered));
    case 'GET join-requests':
      return ok({
        ...rulesNow(joining, offered),
        requests: listOf(joining, false),
        waitlist: listOf(joining, true),
      } satisfies CourseRequests);
    default:
      return failure('not_found');
  }
}
