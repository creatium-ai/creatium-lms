// The files of lessons in the mock API: uploading a PDF, a Word file or slides, and reading one
// back, with the paths, headers and error codes of the real one.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CourseContent, ErrorBody, ErrorCode, LessonFile } from '@open-lms/contracts';
import type { Answer } from './answers.ts';
import { sendFile } from './media.ts';
import { anOfficeFile, officeKindOf } from './office.ts';
import { companyOf, permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { aPdf } from './pdf.ts';
import { PEOPLE } from './personas.ts';

const OFFICE = 'application/vnd.openxmlformats-officedocument';
const TYPES = {
  pdf: 'application/pdf',
  docx: `${OFFICE}.wordprocessingml.document`,
  pptx: `${OFFICE}.presentationml.presentation`,
} as const;
const STATUS = {
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  company_storage_limit: 409,
  payload_too_large: 413,
  unsupported_file: 415,
  storage_unavailable: 503,
} as const satisfies Partial<Record<ErrorCode, number>>;
type Refused = keyof typeof STATUS;
/** In MB: what a company may keep, said where that is full. */
const STORAGE_LIMIT = 500;

/** What a test can make the upload do for one token (see helpers/lesson-files-api.ts). */
export type LessonFilesControl =
  /** `sending`: nothing of the file is read until the test lets it go. */
  | { op: 'hold'; at: 'sending' | null }
  | { op: 'refuse'; code: Refused | null }
  /** Files are kept, and the connection goes before the answer. */
  | { op: 'lose'; answers: boolean };

interface Kept {
  file: LessonFile;
  body: Buffer;
}
interface State {
  isHeld: boolean;
  refuse: Refused | null;
  losesAnswers: boolean;
  kept: Map<string, Kept>;
  /** Uploads whose sender went away before the answer. */
  cut: number;
}

const CONTROL_PATH = '/__lesson-files/control';
const LOG_PATH = '/__lesson-files/log';
const UPLOAD_PATH = '/lesson-files';
const READ = /^\/lesson-files\/([\w-]+)\/file$/;
const LEARNER_READ = /^\/me\/courses\/([\w-]+)\/items\/([\w-]+)\/file$/;
const LOOK_AGAIN_MS = 50;
const CREATED = 201;
const FILE_HEADERS = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy':
    "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
};
const states = new Map<string, State>();

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh: State = {
    isHeld: false,
    refuse: null,
    losesAnswers: false,
    kept: new Map(),
    cut: 0,
  };
  states.set(token, fresh);
  return fresh;
}

const seeded = (type: keyof typeof TYPES, place: number, name: string, body: Buffer): Kept => ({
  file: {
    fileId: `7a7a7a7a-0000-4000-8000-${String(place).padStart(12, '0')}`,
    fileName: `${name}.${type}`,
    byteSize: body.length,
    contentType: TYPES[type],
    uploadedAt: '2026-12-01T09:00:00.000Z',
  },
  body,
});

const PRICES = ['Read this before a renewal call.', 'Say the price once, then stop talking.'];
const PICTURE_BYTES = 240 * 1024;
/** Files that are there from the start: the lessons of one course. */
export const LESSON_FILES = {
  pdf: seeded('pdf', 1, 'Price list 2027', aPdf('Price list 2027', PRICES)),
  word: seeded('docx', 2, 'Call notes template', anOfficeFile('docx', PICTURE_BYTES)),
  slides: seeded(
    'pptx',
    3,
    'Renewal calls, the whole deck for new colleagues',
    anOfficeFile('pptx', PICTURE_BYTES),
  ),
} as const;

const seededFile = (id: string): Kept | undefined =>
  Object.values(LESSON_FILES).find(({ file }) => file.fileId === id);

/** What is there from the start belongs to the company of the learner who reads it. */
const keptFile = (token: string, id: string): Kept | undefined =>
  stateFor(token).kept.get(id) ??
  (companyOf(token) === PEOPLE['files-learner'].organisationId ? seededFile(id) : undefined);

/** What is stored for what was sent: a file is named by its id. Undefined when it is gone. */
export function withFile(
  token: string,
  content: { kind: string; fileId?: string; moreFileIds?: string[] } | null | undefined,
): CourseContent | undefined {
  if (content?.kind !== 'file' || content.fileId === undefined) {
    return (content ?? undefined) as CourseContent | undefined;
  }
  const ids = [content.fileId, ...(content.moreFileIds ?? [])];
  const found = ids.map((id) => keptFile(token, id)?.file);
  const [file, ...more] = found.filter((one) => one !== undefined);
  return file && found.length === more.length + 1
    ? { kind: 'file', file, ...(more.length > 0 && { more }) }
    : undefined;
}

function no(code: Refused): Answer {
  const message = `mock ${code}: this text must never reach the page`;
  const limit = code === 'company_storage_limit' ? { limit: STORAGE_LIMIT } : {};
  const body: ErrorBody = { error: { code, message, requestId: 'mock-lesson-file', ...limit } };
  return { status: STATUS[code], body };
}

/** Waits while a test holds the file back. False when the browser gave up meanwhile. */
async function released(req: IncomingMessage, state: State): Promise<boolean> {
  while (state.isHeld && !req.socket.destroyed) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
  return !req.socket.destroyed;
}

async function bytesOf(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

/** By what is inside, as the real one does: the name says nothing. */
function typeOf(body: Buffer): LessonFile['contentType'] | null {
  if (body.subarray(0, 5).toString('latin1') === '%PDF-') {
    return TYPES.pdf;
  }
  const kind = officeKindOf(body);
  return kind && TYPES[kind];
}

async function take(req: IncomingMessage, token: string, fileName: string): Promise<Answer | null> {
  const state = stateFor(token);
  if (!permissionsNow(token).includes('courses.manage')) {
    return no('forbidden');
  }
  if (!(await released(req, state))) {
    return null;
  }
  const body = await bytesOf(req);
  if (state.refuse) {
    return no(state.refuse);
  }
  return keepFile(token, fileName, body);
}

/** Keeps a file, wherever it came from. */
export function keepFile(token: string, fileName: string, body: Buffer): Answer {
  const contentType = typeOf(body);
  if (contentType === null) {
    return no('unsupported_file');
  }
  const file: LessonFile = {
    fileId: randomUUID(),
    fileName,
    byteSize: body.length,
    contentType,
    uploadedAt: new Date().toISOString(),
  };
  stateFor(token).kept.set(file.fileId, { file, body });
  return { status: CREATED, body: file };
}

function sendKept(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  kept: Kept | undefined,
): void {
  if (!kept) {
    send(res, no('not_found'));
    return;
  }
  const { fileName, contentType } = kept.file;
  const isShown = contentType === TYPES.pdf && url.searchParams.get('download') !== 'true';
  const how = isShown ? 'inline' : 'attachment';
  sendFile(req, res, kept.body, contentType, {
    ...FILE_HEADERS,
    'content-disposition': `${how}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  });
}

/** The files of a lesson, in their order. */
const idsIn = (content: CourseContent | null): string[] =>
  content?.kind === 'file'
    ? [content.file, ...(content.more ?? [])].map(({ fileId }) => fileId)
    : [];

/**
 * Answers the file of a lesson for its learner. False when it is not one.
 * `contentOf` finds what an item holds, if this learner may open it.
 */
export function answerLearnerFile(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  contentOf: (courseId: string, itemId: string) => CourseContent | null,
): boolean {
  const [, courseId, itemId] = LEARNER_READ.exec(url.pathname) ?? [];
  if (courseId === undefined || itemId === undefined) {
    return false;
  }
  const ids = idsIn(contentOf(courseId, itemId));
  const opened = url.searchParams.get('fileId') ?? ids[0];
  if (ids.length === 0) {
    sendKept(req, res, url, undefined);
  } else if (ids.includes(opened)) {
    sendKept(req, res, url, seededFile(opened));
  } else {
    send(res, no('conflict'));
  }
  return true;
}

function control(state: State, command: LessonFilesControl): void {
  if (command.op === 'hold') {
    state.isHeld = command.at !== null;
  } else if (command.op === 'lose') {
    state.losesAnswers = command.answers;
  } else {
    state.refuse = command.code;
  }
}

export const isLessonFilesPath = (pathname: string): boolean =>
  [CONTROL_PATH, LOG_PATH, UPLOAD_PATH].includes(pathname) || READ.test(pathname);

async function answerTest(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const state = stateFor(url.searchParams.get('token') ?? '');
  if (url.pathname === CONTROL_PATH) {
    control(state, (await readJson(req)) as LessonFilesControl);
  }
  send(res, { status: 200, body: { kept: state.kept.size, cut: state.cut } });
}

/** Answers one upload, one file for its author, or one of a test's control requests. */
export async function answerLessonFiles(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  if (url.pathname.startsWith('/__')) {
    await answerTest(req, res, url);
    return;
  }
  const caller = whoCalls(req);
  if ('status' in caller) {
    send(res, personaFailure(caller));
    return;
  }
  const { token } = caller;
  const id = READ.exec(url.pathname)?.[1];
  if (id !== undefined && !permissionsNow(token).includes('courses.manage')) {
    send(res, no('forbidden'));
    return;
  }
  if (id !== undefined) {
    sendKept(req, res, url, keptFile(token, id));
    return;
  }
  // A browser that goes away in the middle of a file is a case to serve, not a crash.
  const fileName = url.searchParams.get('fileName') ?? '';
  const state = stateFor(token);
  const result = await take(req, token, fileName).catch(() => null);
  if (result === null) {
    state.cut += 1;
    req.socket.destroy();
  } else if (state.losesAnswers) {
    req.socket.destroy();
  } else {
    send(res, result);
  }
}
