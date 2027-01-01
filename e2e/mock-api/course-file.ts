// A course as a file: the same paths, statuses and error codes as the real API
// (apps/api/src/course-file). The ZIP has the names of the real files, and nothing in them.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buffer } from 'node:stream/consumers';
import type {
  CheckedCourseFile,
  ErrorBody,
  ErrorCode,
  ImportedCourse,
  ImportedMoodleCourse,
} from '@open-lms/contracts';
import { zipOf } from '../helpers/zip-files.ts';
import { courseNow, draftNow } from './admin-courses.ts';
import { counted, saveModules } from './admin-modules.ts';
import type { Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const STATUS = {
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  package_refused: 422,
  too_many_requests: 429,
} as const satisfies Partial<Record<ErrorCode, number>>;
type Refused = keyof typeof STATUS;

/** What a test can make these routes do for one token (see helpers/course-file-api.ts). */
export interface CourseFileControl {
  /** The next answers say no, for this reason. */
  refuse?: { code: Refused; problems?: string[] } | null;
  /** The file is there whole, and the course is not made yet. */
  hold?: boolean;
  toolsLeftOut?: ImportedCourse['toolsLeftOut'];
  /** The next course is made, and its answer never arrives. */
  loseAnswer?: boolean;
}

const EXPORT = /^\/courses\/([^/]+)\/export$/;
const IMPORT = '/courses/import';
const CHECK = `${IMPORT}/check`;
const MOODLE = `${IMPORT}/moodle`;
const CONTROL = '/__course-file/control';
const CREATED = 201;
const LOOK_AGAIN_MS = 50;
const COURSE_ZIP = zipOf(['course.json', 'pages/1.json'], 0);
/** Starts as gzip does, and is as large as a header. */
export const MOODLE_BACKUP = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3]);
export const LEFT_OUT = [
  { section: 'Before a fire', title: 'Ready?', kind: 'quiz', why: 'activity' },
  { section: 'Before a fire', title: 'The floors', kind: 'page', why: 'parts' },
] as const satisfies ImportedMoodleCourse['leftOut']['first'];
export const FROM_FILE = { title: 'Brände löschen', firstLesson: 'Find the exits' } as const;
const states = new Map<string, CourseFileControl>();
/** What each key made, as in the real API. */
const made = new Map<string, Answer>();

export const isCourseFilePath = (pathname: string): boolean =>
  [IMPORT, CHECK, MOODLE, CONTROL].includes(pathname) || EXPORT.test(pathname);

function no(code: Refused, problems: readonly string[] = []): Answer {
  const message = `mock ${code}: this text must never reach the page`;
  const details = problems.map((path) => ({ path, message }));
  const body: ErrorBody = { error: { code, message, requestId: 'mock-file', details } };
  return { status: STATUS[code], body };
}

function sendCourse(res: ServerResponse, title: string): void {
  res.writeHead(200, {
    'content-type': 'application/zip',
    'content-disposition': `attachment; filename="course.zip"; filename*=UTF-8''${encodeURIComponent(title)}.zip`,
  });
  res.end(COURSE_ZIP);
}

/** The course every file holds, with one lesson. */
function make(token: string, toolsLeftOut: ImportedCourse['toolsLeftOut']): Answer {
  const course = draftNow(token, { title: FROM_FILE.title });
  const url = 'https://learn.example.org/exits';
  const content = { kind: 'link', url, completionRule: 'on_confirm' };
  const items = [{ title: FROM_FILE.firstLesson, content }];
  saveModules(token, course, false, { revision: 0, modules: [{ title: 'Before a fire', items }] });
  const body: ImportedCourse = { course: counted(token, course), toolsLeftOut };
  return { status: CREATED, body };
}

/** What the same file says before it is made. It asks for no room, so its key changes nothing. */
function answerCheck(token: string): Answer {
  const { refuse, toolsLeftOut = [] } = states.get(token) ?? {};
  if (refuse && refuse.code !== 'conflict') {
    return no(refuse.code, refuse.problems);
  }
  const opens = { afterDays: 3 };
  const lessons = [{ title: FROM_FILE.firstLesson, kind: 'link' as const, opens }];
  const body: CheckedCourseFile = {
    title: FROM_FILE.title,
    kind: null,
    modules: [{ title: 'Before a fire', lessons }],
    toolsLeftOut,
  };
  return { status: 200, body };
}

function lost(req: IncomingMessage, token: string): null {
  states.set(token, { ...states.get(token), loseAnswer: false });
  req.socket.destroy();
  return null;
}

function answerTo(req: IncomingMessage, token: string, key: string | null): Answer | null {
  const { refuse, toolsLeftOut = [], loseAnswer } = states.get(token) ?? {};
  if (refuse) {
    return no(refuse.code, refuse.problems);
  }
  const answer = made.get(`${token} ${key}`) ?? make(token, toolsLeftOut);
  if (key) {
    made.set(`${token} ${key}`, answer);
  }
  return loseAnswer ? lost(req, token) : answer;
}

async function takeFile(
  req: IncomingMessage,
  token: string,
  key: string | null,
): Promise<Answer | null> {
  if (!(await buffer(req)).equals(COURSE_ZIP)) {
    return no('package_refused', ['file']);
  }
  while (states.get(token)?.hold) {
    if (req.socket.destroyed) {
      return null;
    }
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
  return answerTo(req, token, key);
}

/** The same course, as if it came from Moodle with more in it than an LMS has. */
async function takeBackup(req: IncomingMessage, token: string): Promise<Answer> {
  if (!(await buffer(req)).equals(MOODLE_BACKUP)) {
    return no('package_refused', ['moodle_backup.xml']);
  }
  const { status, body } = make(token, []);
  const { course } = body as ImportedCourse;
  const leftOut = { count: LEFT_OUT.length, first: [...LEFT_OUT] };
  return { status, body: { course, leftOut } satisfies ImportedMoodleCourse };
}

function giveFile(res: ServerResponse, token: string, id: string): void {
  const course = courseNow(token, id);
  const refuse = states.get(token)?.refuse;
  if (refuse || !course) {
    send(res, refuse ? no(refuse.code) : no('not_found'));
    return;
  }
  sendCourse(res, course.title);
}

async function answerControl(req: IncomingMessage, url: URL): Promise<Answer> {
  const token = url.searchParams.get('token') ?? '';
  const command = (await readJson(req)) as CourseFileControl;
  states.set(token, { ...states.get(token), ...command });
  return { status: 200, body: { status: 'ok' } };
}

/** What becomes of a file that was sent. Null: nobody waits for the answer any more. */
async function answerUpload(req: IncomingMessage, token: string, url: URL): Promise<Answer | null> {
  if (url.pathname === MOODLE) {
    return takeBackup(req, token);
  }
  if (url.pathname === CHECK) {
    const isFile = (await buffer(req)).equals(COURSE_ZIP);
    return isFile ? answerCheck(token) : no('package_refused', ['file']);
  }
  return takeFile(req, token, url.searchParams.get('key'));
}

export async function answerCourseFile(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname === CONTROL) {
    send(res, await answerControl(req, url));
    return;
  }
  const caller = whoCalls(req);
  if ('status' in caller) {
    send(res, personaFailure(caller));
  } else if (!permissionsNow(caller.token).includes('courses.manage')) {
    send(res, no('forbidden'));
  } else if ([CHECK, IMPORT, MOODLE].includes(url.pathname)) {
    const answer = await answerUpload(req, caller.token, url);
    if (answer) {
      send(res, answer);
    }
  } else {
    giveFile(res, caller.token, EXPORT.exec(url.pathname)?.[1] ?? '');
  }
}
