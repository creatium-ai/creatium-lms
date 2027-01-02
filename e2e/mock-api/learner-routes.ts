// Routes the learner pages call, plus two addresses only tests use: one to make things go
// wrong for a signed-in test, one to read what the mock has stored for it.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pickCourse } from './active-course.ts';
import { answerCoach, launchCoach, recordResult } from './coach.ts';
import {
  answerCoaches,
  disconnect,
  finishSignIn,
  listConnections,
  startSignIn,
} from './connections.ts';
import {
  confirmCompletion,
  NOT_FOUND,
  launchCourse,
  listCourses,
  NOT_VALID,
  readCourse,
  readProfile,
  REAL_REPORT_EVERY_SECONDS,
  renewPlayback,
  reportProgress,
  type Answer,
} from './learning.ts';
import { answerMySessions, joinRoom, markPresent, openRoom } from './classroom-sessions.ts';
import { answerMyQuestion, answerMyTries } from './my-questions.ts';
import { answerMyEntries, answerMyEntry } from './entries.ts';
import { answerMyHandInFiles, answerMyHandIns, answerMyPeers, reviewFor } from './hand-ins.ts';
import { answerLearnerFile, LESSON_FILES } from './lesson-files.ts';
import { searchLessons } from './lesson-search.ts';
import { answerMedia } from './media.ts';
import { listPaths, readPath } from './my-paths.ts';
import { readSummary } from './my-summary.ts';
import { itemsOf, withItems, type MockEnrolment } from './courses.ts';
import { answerPoll } from './polls.ts';
import { contentToRead, explainItem, launchItem, readOutline } from './outline.ts';
import {
  answerCalendar,
  answerCalendarLink,
  endCalendarLink,
  makeCalendarLink,
} from './calendar-link.ts';
import { readCoachMemory, switchCoachMemory } from './coach-memory.ts';
import { chooseNotice, readNotices } from './notice-choices.ts';
import { readOwnName, saveOwnName } from './own-name.ts';
import { addMine, keepMyFile, listMine, removeMine } from './prior-learning.ts';
import {
  disconnectOwnGoogle,
  readOwnSignIn,
  saveOwnPassword,
  turnOffOwnTwoStep,
} from './own-sign-in.ts';
import { answerCertificateFile, awardFrom } from './certificates.ts';
import { myGrades } from './grades.ts';
import { answerPackage } from './package-content.ts';
import { BROKEN_REQUEST_ID, type MockFailure } from './personas.ts';
import { answerPreview, answerUploaded } from './playback.ts';
import {
  callerOf,
  sessionFor,
  stoppedSession,
  tokenOf,
  type CallName,
  type Session,
} from './sessions.ts';
import { certificateEnds, renewCourse } from './renewals.ts';
import { mySkillCourses } from './skill-links.ts';
import { readMyPlan, stepInMyPlan } from './skill-plans.ts';
import { answerTool } from './tool-page.ts';
import { uploadedFile } from './uploaded-file.ts';

const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const ANY = '([^/]+)';

interface Call {
  session: Session;
  /** The id in the address; empty when the address has none or it is not an id. */
  id: string;
  /** The second id, for an address that has two. */
  itemId: string;
  url: URL;
  body: unknown;
}

interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: RegExp;
  name: CallName;
  run: (call: Call) => Answer;
}

const withId = (run: (call: Call) => Answer) => (call: Call) =>
  new RegExp(`^${ID}$`).test(call.id) ? run(call) : NOT_VALID;

const CALENDAR_ROUTES: readonly Route[] = (
  [
    ['GET', (c) => answerCalendarLink(c.session)],
    ['POST', (c) => makeCalendarLink(c.session, c.body)],
    ['DELETE', (c) => endCalendarLink(c.session)],
  ] as const satisfies readonly [Route['method'], Route['run']][]
).map(([method, run]) => ({ method, run, path: /^\/me\/calendar-link$/, name: 'calendarLink' }));

const ENTRIES = `^/me/attempts/${ANY}/entries`;
const ENTRY_ROUTES: readonly Route[] = (
  [
    ['GET', '$', (c) => answerMyEntries(c.session, c.id, { query: c.url.searchParams })],
    ['POST', '$', (c) => answerMyEntries(c.session, c.id, { body: c.body })],
    ['PUT', `/${ANY}$`, (c) => answerMyEntry(c.session, c.id, c.itemId, { body: c.body })],
    ['DELETE', `/${ANY}$`, (c) => answerMyEntry(c.session, c.id, c.itemId)],
  ] as const satisfies readonly [Route['method'], string, Route['run']][]
).map(([method, end, run]) => ({
  method,
  run: withId(run),
  path: new RegExp(`${ENTRIES}${end}`),
  name: 'entries',
}));

const ROUTES: readonly Route[] = [
  ...CALENDAR_ROUTES,
  {
    method: 'GET',
    path: /^\/me\/notice-choices$/,
    name: 'noticeChoices',
    run: (c) => readNotices(c.session),
  },
  {
    method: 'PUT',
    path: /^\/me\/notice-choices$/,
    name: 'noticeChoices',
    run: (c) => chooseNotice(c.session, c.body),
  },
  ...ENTRY_ROUTES,
  { method: 'GET', path: /^\/me\/name$/, name: 'readName', run: (c) => readOwnName(c.session) },
  {
    method: 'PUT',
    path: /^\/me\/name$/,
    name: 'saveName',
    run: (c) => saveOwnName(c.session, c.body),
  },
  {
    method: 'GET',
    path: /^\/me\/coach-memory$/,
    name: 'coachMemory',
    run: (c) => readCoachMemory(c.session),
  },
  {
    method: 'PUT',
    path: /^\/me\/coach-memory$/,
    name: 'coachMemory',
    run: (c) => switchCoachMemory(c.session, c.body),
  },
  {
    method: 'DELETE',
    path: /^\/me\/coach-memory$/,
    name: 'coachMemory',
    run: (c) => readCoachMemory(c.session),
  },
  {
    method: 'GET',
    path: /^\/me\/sign-in$/,
    name: 'ownSignIn',
    run: (c) => readOwnSignIn(c.session),
  },
  {
    method: 'PUT',
    path: /^\/me\/password$/,
    name: 'ownSignIn',
    run: (c) => saveOwnPassword(c.session, c.body),
  },
  {
    method: 'DELETE',
    path: /^\/me\/two-step$/,
    name: 'ownSignIn',
    run: (c) => turnOffOwnTwoStep(c.session),
  },
  {
    method: 'DELETE',
    path: /^\/me\/google$/,
    name: 'ownSignIn',
    run: (c) => disconnectOwnGoogle(c.session),
  },
  {
    method: 'GET',
    path: /^\/me\/learning-paths$/,
    name: 'paths',
    run: (c) => listPaths(c.session),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/learning-paths/${ANY}$`),
    name: 'paths',
    run: withId((c) => readPath(c.session, c.id)),
  },
  {
    method: 'GET',
    path: /^\/me\/profile$/,
    name: 'profile',
    run: (c) => readProfile(c.session),
  },
  {
    method: 'GET',
    path: /^\/me\/prior-learning$/,
    name: 'priorLearning',
    run: (c) => listMine(c.session),
  },
  {
    method: 'POST',
    path: /^\/me\/prior-learning$/,
    name: 'priorLearning',
    run: (c) => addMine(c.session, c.body),
  },
  {
    method: 'DELETE',
    path: new RegExp(`^/me/prior-learning/${ID}$`),
    name: 'priorLearning',
    run: (c) => removeMine(c.session, c.id),
  },
  {
    method: 'PUT',
    path: new RegExp(`^/me/prior-learning/${ID}/file$`),
    name: 'priorLearning',
    run: (c) => keepMyFile(c.session, c.id),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/skills/${ID}/courses$`),
    name: 'skillCourses',
    run: (c) => mySkillCourses(c.session, c.id),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/skills/${ID}/plan$`),
    name: 'skillPlan',
    run: (c) => readMyPlan(c.session, c.id),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/skills/${ID}/plan$`),
    name: 'skillPlan',
    run: (c) => stepInMyPlan(c.session, c.id, c.body),
  },
  {
    method: 'GET',
    path: /^\/me\/progress\/summary$/,
    name: 'summary',
    run: (c) => readSummary(c.session),
  },
  {
    method: 'GET',
    path: /^\/me\/courses$/,
    name: 'list',
    run: (c) => listCourses(c.session, c.url),
  },
  {
    method: 'PUT',
    path: /^\/me\/active-course$/,
    name: 'choice',
    run: (c) => pickCourse(c.session, c.body),
  },
  {
    method: 'GET',
    path: /^\/me\/lesson-search$/,
    name: 'lessonSearch',
    run: (c) => searchLessons(c.session, c.url),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/courses/${ANY}/certificate$`),
    name: 'certificate',
    run: ({ id, session }) => {
      const body = awardFrom(session, id);
      return body ? { ok: true, body } : NOT_FOUND;
    },
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/courses/${ANY}/certificate/renewal$`),
    name: 'certificate',
    run: withId((c) => renewCourse(c.session, c.id)),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/courses/${ANY}/grades$`),
    name: 'grades',
    run: ({ id }) => ({ ok: true, body: myGrades(id) }),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/courses/${ANY}$`),
    name: 'read',
    run: withId((c) => readCourse(c.session, c.id)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/courses/${ANY}/launch$`),
    name: 'launch',
    run: withId((c) => launchCourse(c.session, c.id)),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/courses/${ANY}/outline$`),
    name: 'outline',
    run: withId((c) => readOutline(c.session, c.id)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/courses/${ANY}/items/${ANY}/launch$`),
    name: 'launch',
    run: withId((c) => launchItem(c.session, c.id, c.itemId)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/courses/${ANY}/items/${ANY}/explanation$`),
    name: 'explain',
    run: withId((c) => explainItem(c.session, c.id, c.itemId)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/progress$`),
    name: 'progress',
    run: withId((c) => reportProgress(c.session, c.id, c.body)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/complete$`),
    name: 'complete',
    run: withId((c) => confirmCompletion(c.session, c.id)),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/attempts/${ANY}/sessions$`),
    name: 'classroom',
    run: withId((c) => answerMySessions(c.session, c.id)),
  },
  {
    method: 'PUT',
    path: new RegExp(`^/me/attempts/${ANY}/sessions$`),
    name: 'classroom',
    run: withId((c) => answerMySessions(c.session, c.id, { body: c.body })),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/sessions/${ANY}/join$`),
    name: 'classroom',
    run: withId((c) => joinRoom(c.id, c.itemId)),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/attempts/${ANY}/question-tries$`),
    name: 'questions',
    run: withId((c) => answerMyTries(c.session, c.id, false)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/question-tries$`),
    name: 'questions',
    run: withId((c) => answerMyTries(c.session, c.id, true)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/question-tries/${ANY}/answers$`),
    name: 'questions',
    run: withId((c) => answerMyQuestion(c.session, [c.id, c.itemId], c.body)),
  },
  {
    method: 'GET',
    path: new RegExp(`^/me/attempts/${ANY}/hand-ins$`),
    name: 'handIns',
    run: withId((c) => answerMyHandIns(c.session, c.id)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/hand-ins$`),
    name: 'handIns',
    run: withId((c) => answerMyHandIns(c.session, c.id, { body: c.body })),
  },
  ...[false, true].map((isSent): Route => ({
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/peer-reviews${isSent ? '/[^/]+' : ''}$`),
    name: 'handIns',
    run: withId((c) => answerMyPeers(c.session, c.id, { isSent, body: c.body })),
  })),
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/poll$`),
    name: 'poll',
    run: withId((c) => answerPoll(c.session, c.id, c.body)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/courses/${ANY}/context-launch$`),
    name: 'coach',
    run: withId((c) => launchCoach(c.session, c.id)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/launches/${ANY}/result$`),
    name: 'result',
    run: withId((c) => recordResult(c.session, c.id, c.body)),
  },
  {
    method: 'GET',
    path: /^\/me\/connectors$/,
    name: 'connections',
    run: (c) => listConnections(c.session.connection),
  },
  {
    method: 'POST',
    path: /^\/me\/connectors\/finish$/,
    name: 'connections',
    run: (c) => finishSignIn(c.session.connection, c.body),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/connectors/${ANY}/sign-in$`),
    name: 'connections',
    run: (c) => startSignIn(c.session.connection, c.id),
  },
  {
    method: 'DELETE',
    path: new RegExp(`^/me/connectors/${ANY}$`),
    name: 'connections',
    run: (c) => disconnect(c.session.connection, c.id),
  },
  {
    method: 'PUT',
    path: new RegExp(`^/me/connectors/${ANY}/coaches$`),
    name: 'connections',
    run: (c) => answerCoaches(c.session.connection, c.id, c.body),
  },
  {
    method: 'POST',
    path: new RegExp(`^/me/attempts/${ANY}/playback$`),
    name: 'playback',
    run: withId((c) => renewPlayback(c.session, c.id, c.body)),
  },
];

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'x-request-id': BROKEN_REQUEST_ID });
  res.end(JSON.stringify(body));
}

function fail(res: ServerResponse, { status, code, details }: MockFailure): void {
  const message = `mock ${code}: this text must never reach the page`;
  send(res, status, { error: { code, message, details, requestId: BROKEN_REQUEST_ID } });
}

async function bodyOf(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') as unknown;
  } catch {
    return undefined;
  }
}

async function answerRoute(req: IncomingMessage, res: ServerResponse, url: URL, route: Route) {
  const caller = callerOf(tokenOf(req.headers.authorization));
  if ('dropped' in caller) {
    req.socket.destroy();
    return;
  }
  if ('failure' in caller) {
    fail(res, caller.failure);
    return;
  }
  const { session } = caller;
  session.calls[route.name] += 1;
  const [, id = '', itemId = ''] = route.path.exec(url.pathname) ?? [];
  const answer = route.run({ session, id, itemId, url, body: await bodyOf(req) });
  if (answer.ok) {
    send(res, 200, answer.body);
  } else {
    fail(res, answer.failure);
  }
}

interface Control {
  action?: string;
  courseId?: string;
  itemId?: string;
  count?: number;
  dueAt?: string;
  endsAt?: string | null;
  opensAt?: string;
  waitsFor?: { id: string; percent?: number };
  title?: string;
  comment?: string;
}

/** The course and, when it is made of modules, everything in it. */
const heldIn = (session: Session, courseId: string | undefined): MockEnrolment[] =>
  withItems(session.enrolments.filter(({ course }) => course.id === courseId));

const CONTROLS: Record<string, (session: Session, control: Control) => void> = {
  expire: (session) => void (session.expired = true),
  restore: (session) => void (session.expired = false),
  deactivate: (session) => void (session.deactivated = true),
  'no-skills': (session) =>
    void (session.profile = { ...session.profile, skills: [], weaknesses: [] }),
  'no-connectors': (session) => void (session.connection.offered = false),
  'no-coach-memory': (session) =>
    void (session.coachMemory = { ...session.coachMemory, available: false }),
  // Their own account is connected, and its first read runs, or is over.
  'reading-connector': (session) =>
    void Object.assign(session.connection, { connected: true, coachesMayUse: true, reading: true }),
  'connector-read': (session) => void (session.connection.reading = false),
  'fail-connectors': (session, { count }) => void (session.connection.failReads = count ?? 1),
  'fail-profiles': (session, { count }) => void (session.failProfiles = count ?? 1),
  'fail-reports': (session, { count }) => void (session.failReports = count ?? 1),
  'fail-lists': (session, { count }) => void (session.failLists = count ?? 1),
  'fail-outlines': (session, { count }) => void (session.failOutlines = count ?? 1),
  'fail-launches': (session, { count }) => void (session.failLaunches = count ?? 1),
  'lose-answers': (session, { count }) => void (session.loseAnswers = count ?? 1),
  'fail-saves': (session, { count }) => void (session.failSaves = count ?? 1),
  'fail-names': (session, { count }) => void (session.failNames = count ?? 1),
  'fail-calendar': (session, { count }) => void (session.failCalendar = count ?? 1),
  'fail-notices': (session, { count }) => void (session.failNotices = count ?? 1),
  'fail-choices': (session, { count }) => void (session.choice.fail = count ?? 1),
  'no-choices': (session) => void (session.choice.isKept = false),
  'short-launches': (session, { count }) => void (session.launchLastsSeconds = count ?? 1),
  'paths-down': (session) => void (session.pathsDown = true),
  'packages-off': (session) => void (session.packagesOff = true),
  'explain-lessons': (session) => void (session.explains = true),
  // The next launch asks for a report as seldom as the real API does.
  'slow-reports': (session) => void (session.reportEverySeconds = REAL_REPORT_EVERY_SECONDS),
  'slow-answers': (session, { count }) => void (session.answerAfterMs = count ?? 0),
  // Addresses given from now on work this long.
  'short-playback': (session, { count }) => void (session.playbackSeconds = count ?? 1),
  // The file of a course, or of one lesson by its own id.
  'replace-file': (session, { courseId }) =>
    withItems(session.enrolments).forEach(({ course }) => {
      if (course.id === courseId && course.content?.kind === 'video') {
        course.content = { ...course.content, file: uploadedFile(randomUUID()) };
      }
      if (course.id === courseId && course.content?.kind === 'file') {
        course.content = { kind: 'file', file: LESSON_FILES.slides.file };
      }
    }),
  // An admin turns on that the lessons of a course open in order.
  prerequisite: (session, { courseId }) =>
    heldIn(session, courseId).forEach((held) => void (held.course.prerequisite = true)),
  'in-order': (session, { courseId }) =>
    heldIn(session, courseId).forEach((held) => void (held.course.inOrder = true)),
  unpublish: (session, { courseId }) =>
    heldIn(session, courseId).forEach((held) => void (held.course.published = false)),
  remove: (session, { courseId }) =>
    heldIn(session, courseId).forEach((held) => void (held.removed = true)),
  // An admin marks the course as completed, at 01:30 in India: still the day before in UTC.
  'mark-complete': (session, { courseId }) =>
    session.enrolments
      .filter(({ course }) => course.id === courseId)
      .forEach((held) => {
        held.completedAt = '2026-12-10T20:00:00.000Z';
        held.completedDay = '2026-12-11';
        held.completedByHand = true;
      }),
  // They finished it almost a year ago, and its certificate ends in so many days.
  'certificate-ends': (session, { courseId, count }) =>
    session.enrolments
      .filter(({ course }) => course.id === courseId)
      .forEach((held) => certificateEnds(held, count ?? 1)),
  // An admin gives the course another due date.
  'set-due': (session, { courseId, dueAt }) =>
    session.enrolments
      .filter(({ course }) => course.id === courseId)
      .forEach((held) => void (held.dueAt = dueAt ?? null)),
  'set-course-titles': (session, { title }) => {
    if (!title) {
      return;
    }
    for (const held of session.enrolments) {
      held.course = { ...held.course, title };
    }
  },
  // An admin sets or takes away the day the person's access ends.
  'set-end': (session, { courseId, endsAt }) =>
    session.enrolments
      .filter(({ course }) => course.id === courseId)
      .forEach((held) => void (held.endsAt = endsAt ?? null)),
  // An author gives a lesson the day it opens.
  'opens-at': (session, { courseId, itemId, opensAt }) =>
    heldIn(session, courseId)
      .flatMap((held) => itemsOf(held))
      .filter(({ course }) => course.id === itemId)
      .forEach(({ course }) => void (course.opensAt = opensAt)),
  // An author says which lesson comes before another one.
  'waits-for': (session, { courseId, itemId, waitsFor }) =>
    heldIn(session, courseId)
      .flatMap((held) => itemsOf(held))
      .filter(({ course }) => course.id === itemId)
      .forEach(({ course }) => void (course.waitsFor = waitsFor)),
  // An author gives a lesson to a group that this learner is not in.
  'for-others': (session, { courseId, itemId }) =>
    heldIn(session, courseId)
      .flatMap((held) => itemsOf(held))
      .filter(({ course }) => course.id === itemId)
      .forEach(({ course }) => Object.assign(course, { forOthers: true, optional: true })),
  // A trainer answers the work of one lesson: with a comment it is to be changed.
  'review-hand-in': (session, { itemId = '', comment }) =>
    reviewFor(session, itemId, {
      decision: comment ? 'revise' : 'accept',
      comment: comment ?? null,
      score: null,
    }),
  'optional-item': (session, { courseId, itemId }) =>
    heldIn(session, courseId)
      .flatMap(({ modules }) => modules?.flatMap(({ items }) => items) ?? [])
      .filter(({ course }) => course.id === itemId)
      .forEach(({ course }) => {
        course.optional = true;
      }),
  // A trainer marks the learner at a classroom session.
  'mark-present': (session, { itemId = '' }) => markPresent(session, itemId),
  // The first date of a classroom session is in the meeting room, and goes on now.
  'open-room': (session, { itemId = '' }) => openRoom(session, itemId),
  // An author takes one item out of a course.
  'remove-item': (session, { courseId, itemId }) =>
    heldIn(session, courseId)
      .flatMap(({ modules }) => modules ?? [])
      .forEach((module) => {
        module.items = module.items.filter(({ course }) => course.id !== itemId);
      }),
};

async function answerControl(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const session = sessionFor(url.searchParams.get('token') ?? '');
  const control = ((await bodyOf(req)) ?? {}) as Control;
  const change = CONTROLS[control.action ?? ''];
  if (!session || !change) {
    fail(res, { status: 400, code: 'validation_failed' });
    return;
  }
  change(session, control);
  send(res, 200, { ok: true });
}

function answerState(res: ServerResponse, url: URL): void {
  const session = sessionFor(url.searchParams.get('token') ?? '');
  const courseId = url.searchParams.get('courseId');
  // An item is found by its own id.
  const enrolment = withItems(session?.enrolments ?? []).find(
    ({ course }) => course.id === courseId,
  );
  send(res, 200, {
    calls: session?.calls ?? null,
    attempt: enrolment?.attempt ?? null,
    completedAt: enrolment?.completedAt ?? null,
  });
}

// A test turned this session off: "who is this?" must say so too.
function answerStoppedMe(req: IncomingMessage, res: ServerResponse): boolean {
  const failure = stoppedSession(tokenOf(req.headers.authorization));
  if (failure) {
    fail(res, failure);
  }
  return failure !== null;
}

const answerFile = (req: IncomingMessage, res: ServerResponse, url: URL): boolean =>
  answerLearnerFile(req, res, url, (courseId, itemId) =>
    contentToRead(sessionFor(tokenOf(req.headers.authorization)), courseId, itemId),
  );

const answerWorkFile = (req: IncomingMessage, res: ServerResponse, url: URL): boolean =>
  answerMyHandInFiles(req, res, url, sessionFor(tokenOf(req.headers.authorization)));

// Each knows its own addresses, and is false for any other.
const CONTENT = [
  answerCalendar,
  answerCertificateFile,
  answerUploaded,
  answerFile,
  answerWorkFile,
  answerPackage,
  answerTool,
  answerMedia,
];

/** Answers a learner route, test address or content address. False when it is none of them. */
export function answerLearner(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  if (url.pathname === '/me') {
    return answerStoppedMe(req, res);
  }
  if (url.pathname === '/__learning/control') {
    void answerControl(req, res, url);
    return true;
  }
  if (url.pathname === '/__learning/state') {
    answerState(res, url);
    return true;
  }
  const route = ROUTES.find(
    (known) => known.method === req.method && known.path.test(url.pathname),
  );
  if (route) {
    void answerRoute(req, res, url, route);
    return true;
  }
  return (
    answerCoach(res, url) ||
    answerPreview(req, res, url, sessionFor(tokenOf(req.headers.authorization))) ||
    CONTENT.some((answer) => answer(req, res, url))
  );
}
