// The course files the LMS makes by itself: the same paths, statuses and shapes as the real API
// (apps/api/src/routes/course-backups.ts). Turning them on makes a file of each course at once.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CourseBackupSettingsBody,
  type CourseBackup,
  type CourseBackupSettings,
  type ImportedCourse,
} from '@open-lms/contracts';
import { zipOf } from '../helpers/zip-files.ts';
import { coursesNow, draftNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const START = '/course-backups';
const WEEK_MS = 7 * 86_400_000;
const FILE_BYTES = 24 * 1024 ** 2;
const ZIP = zipOf(['course.json'], 0);

interface Kept {
  every: CourseBackupSettings['every'];
  keep: number | null;
  files: CourseBackup[];
}
const kept = new Map<string, Kept>();
const madeBy = new Map<string, Answer>();

const ok = (body: unknown, status = 200): Answer => ({ status, body });

function keptOf(token: string): Kept {
  const key = keyOf(token);
  const now = kept.get(key) ?? { every: null, keep: null, files: [] };
  kept.set(key, now);
  return now;
}

const viewOf = ({ every, keep }: Kept): CourseBackupSettings => ({
  every,
  keep,
  available: true,
  nextAt: every && new Date(Date.now() + WEEK_MS).toISOString(),
  waiting: 0,
  notMade: { count: 0, first: [] },
});

async function change(req: IncomingMessage, token: string): Promise<Answer> {
  const input = CourseBackupSettingsBody.safeParse(await readJson(req));
  if (!input.success) {
    return failure('validation_failed');
  }
  const now = keptOf(token);
  const { every, keep } = input.data;
  Object.assign(now, { every, keep: every && keep });
  if (every && now.files.length === 0) {
    const createdAt = new Date().toISOString();
    now.files = coursesNow(token).map(({ title }) => ({
      ...{ id: crypto.randomUUID(), title, byteSize: FILE_BYTES, createdAt, courseGone: false },
    }));
  }
  return ok(viewOf(now));
}

function listed({ files }: Kept, search: string): Answer {
  const words = search.toLowerCase();
  const items = files.filter(({ title }) => title.toLowerCase().includes(words));
  return ok({ items, nextCursor: null });
}

/** A draft by the name in the file. The same key answers with the course it made. */
function restored(token: string, { title }: CourseBackup, key: string): Answer {
  const before = madeBy.get(key);
  if (before) {
    return before;
  }
  const body: ImportedCourse = { course: draftNow(token, { title }), toolsLeftOut: [] };
  const answer = ok(body, 201);
  madeBy.set(key, answer);
  return answer;
}

function sendFile(res: ServerResponse): null {
  res.writeHead(200, {
    'content-type': 'application/zip',
    'content-disposition': 'attachment; filename="course.zip"',
  });
  res.end(ZIP);
  return null;
}

export const isCourseBackupsPath = (path: string): boolean =>
  path === START || path.startsWith(`${START}/`);

/** Null once the answer is on its way. */
async function answerTo(
  req: IncomingMessage,
  res: ServerResponse,
  { url, token }: { url: URL; token: string },
): Promise<Answer | null> {
  const [id, part] = url.pathname.slice(START.length + 1).split('/');
  if (!permissionsNow(token).includes(part ? 'courses.manage' : 'platform.manage')) {
    return failure('forbidden');
  }
  const now = keptOf(token);
  if (id === 'settings') {
    return req.method === 'PUT' ? change(req, token) : ok(viewOf(now));
  }
  if (!id) {
    return listed(now, url.searchParams.get('search') ?? '');
  }
  const file = now.files.find((one) => one.id === id);
  if (!file) {
    return failure('not_found');
  }
  if (req.method === 'DELETE') {
    now.files = now.files.filter((one) => one !== file);
    return { status: 204, body: null };
  }
  return part === 'restore'
    ? restored(token, file, `${token} ${url.searchParams.get('key')}`)
    : sendFile(res);
}

export async function answerCourseBackups(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const who = whoCalls(req);
  const answer =
    'token' in who ? await answerTo(req, res, { url, token: who.token }) : personaFailure(who);
  if (answer) {
    send(res, answer);
  }
}
