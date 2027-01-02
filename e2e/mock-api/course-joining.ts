import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  AnswerRequestsBody,
  JoinRulesEdit,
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
import { isForManager, MANAGER_NAME } from './team-managers.ts';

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

export const askerOf = ({ token }: Request): Person | undefined =>
  PEOPLE[token.replace(/~.*$/, '') as keyof typeof PEOPLE] as Person | undefined;

/** Every request of the company that waits for a yes. */
export function waitingIn(token: string) {
  const company = `${keyOf(token)} `;
  return [...courses]
    .filter(([key]) => key.startsWith(company))
    .flatMap(([key, joining]) =>
      joining.requests
        .filter(({ waits }) => !waits)
        .map((request) => ({ joining, request, courseId: key.slice(company.length) })),
    );
}

const managerOf = ({ token, waits }: Request) =>
  !waits && isForManager(token) && MANAGER_NAME ? { manager: MANAGER_NAME } : {};

function listOf({ requests }: Joining, waits: boolean) {
  const people = requests
    .filter((one) => one.waits === waits)
    .flatMap((request) => {
      const { id, since } = request;
      const person = askerOf(request);
      const about = { id, since, ...managerOf(request) };
      return person
        ? [{ ...about, userId: person.id, name: person.displayName, email: person.email }]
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

/** Answers one. From the waitlist somebody gets the course also when it is full. */
export function settle(joining: Joining, course: Course, request: Request, approve: boolean) {
  if (!approve) {
    joining.requests = joining.requests.filter((one) => one !== request);
    return 'declined';
  }
  if (request.waits || !isFull(joining)) {
    give(joining, request.token, course);
    return 'enrolled';
  }
  request.waits = true;
  return 'waitlisted';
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
    done[settle(joining, course, request, approve)] += 1;
  }
  return ok(done);
}

const PATH = /^\/courses\/([^/]+)\/(join-rules|join-requests|join-requests\/answer)$/;
export const isJoiningPath = (path: string) => PATH.test(path);

/** The settings of a course, and the requests for it, for someone who may enroll people. */
export async function answerJoining(
  req: IncomingMessage,
  token: string,
  path: string,
  isOffered: (courseId: string) => boolean,
): Promise<Answer> {
  const [, id, what] = PATH.exec(path) ?? [];
  const course = courseNow(token, id);
  if (!permissionsNow(token).includes('enrolments.manage')) {
    return failure('forbidden');
  }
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
