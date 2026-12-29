// The video upload routes of the mock API: the same paths, statuses and error codes as the real
// one, with small parts so that a small file has many. It keeps no bytes, only how many came.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Course, CourseContent, ErrorBody, ErrorCode, VideoUpload } from '@open-lms/contracts';
import { courseNow, whenDeleted } from './admin-courses.ts';
import { contentAt, isDivided, placeRefusal, putPackage, type Place } from './admin-modules.ts';
import type { Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { BROKEN_REQUEST_ID } from './personas.ts';
import { liveUnseen } from './upload-seen.ts';
import { PART_BYTES } from './video-part-size.ts';

export const UPLOADED_SECONDS = 754;

/** What a test can make the upload routes do for one token (see helpers/uploads-api.ts). */
export type UploadsControl =
  /** Parts are answered until this many are there; the rest wait until `null` lets them go. */
  | { op: 'hold'; after: number | null }
  | { op: 'fail'; mode: 'down' | 'storage' | 'full' | 'signed_out' | null }
  | { op: 'limit'; bytes: number }
  | { op: 'unreadable' }
  | { op: 'expire' }
  /** Another browser sends the rest of every open upload, and has it checked. */
  | { op: 'finish' }
  /** Whoever was checking the open uploads stopped, longer ago than checking may take. */
  | { op: 'stall' };

export interface PartSeen {
  part: number;
  bytes: number;
}
interface State {
  uploads: VideoUpload[];
  /** What completing answered: asked again, it answers the same. */
  finished: Map<string, Answer>;
  /** What the lesson of each upload played when that started. */
  replaces: Map<string, string>;
  hold: number | null;
  failure: Extract<UploadsControl, { op: 'fail' }>['mode'];
  limit: number;
  unreadable: boolean;
  /** Every part that arrived whole, in order. */
  seen: PartSeen[];
  /** How many parts are here and held back now. */
  held: number;
}

const CONTROL_PATH = '/__uploads/control';
const LOG_PATH = '/__uploads/log';
const ONE = /^\/video-uploads\/([^/]+)(?:\/(complete|parts\/(\d+)))?$/;
const OF_COURSE = /^\/courses\/([^/]+)\/(?:(modules|items)\/([^/]+)\/)?video-uploads$/;
const DAY_MS = 86_400_000;
/** Longer than the 10 minutes that checking may take. */
const STALLED_MS = 660_000;
const LOOK_AGAIN_MS = 50;
const NO_LIMIT = Number.MAX_SAFE_INTEGER;
const states = new Map<string, State>();

const STATUS = {
  forbidden: 403,
  not_found: 404,
  validation_failed: 400,
  unauthenticated: 401,
  conflict: 409,
  item_changed: 409,
  payload_too_large: 413,
  unsupported_video: 415,
  video_unreadable: 422,
  storage_unavailable: 503,
} as const satisfies Partial<Record<ErrorCode, number>>;
const no = (code: keyof typeof STATUS): Answer => personaFailure({ status: STATUS[code], code });
const ok = (body: unknown, status = 200): Answer => ({ status, body });

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh: State = {
    uploads: [],
    finished: new Map(),
    replaces: new Map(),
    hold: null,
    failure: null,
    limit: NO_LIMIT,
    unreadable: false,
    seen: [],
    held: 0,
  };
  states.set(token, fresh);
  return fresh;
}

const inADay = (): string => new Date(Date.now() + DAY_MS).toISOString();

interface Target {
  courseId: string;
  /** Left out for the video of a whole course. */
  place: Place | null;
}

function targetOf(pathname: string): Target {
  const [, courseId = '', where, id = ''] = OF_COURSE.exec(pathname) ?? [];
  return { courseId, place: where ? { kind: where as Place['kind'], id } : null };
}

/** Where an upload goes, as it is said of it from its first answer on. */
function placeOf({ moduleId, itemId }: VideoUpload): Place | null {
  if (moduleId !== undefined) {
    return { kind: 'modules', id: moduleId };
  }
  return itemId === undefined ? null : { kind: 'items', id: itemId };
}

/** What a lesson plays, to tell whether it was given something else. */
function playedAt(token: string, course: Course, place: Place | null): string {
  const content = place && contentAt(token, course, place);
  if (!content) {
    return '';
  }
  const file = content.kind === 'video' ? content.file?.videoId : undefined;
  return [content.kind, 'url' in content ? content.url : '', file].join(' ');
}

/** Null for a file over the limit. */
function start(
  state: State,
  { courseId, place }: Target,
  body: Partial<VideoUpload>,
): VideoUpload | null {
  const { fileName = '', byteSize = 0 } = body;
  if (byteSize > state.limit) {
    return null;
  }
  const upload: VideoUpload = {
    uploadId: randomUUID(),
    courseId,
    ...(place && { [place.kind === 'modules' ? 'moduleId' : 'itemId']: place.id }),
    fileName,
    byteSize,
    partSize: PART_BYTES,
    partCount: Math.ceil(byteSize / PART_BYTES),
    receivedParts: [],
    state: 'uploading',
    expiresAt: inADay(),
  };
  state.uploads.push(upload);
  return upload;
}

/** Waits while a test holds the parts back. False when the browser gave up meanwhile. */
async function released(req: IncomingMessage, state: State, upload: VideoUpload): Promise<boolean> {
  while (state.hold !== null && upload.receivedParts.length >= state.hold) {
    if (req.socket.destroyed) {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
  return !req.socket.destroyed;
}

async function takePart(
  req: IncomingMessage,
  state: State,
  upload: VideoUpload,
  part: number,
): Promise<Answer | null> {
  const expected = Math.min(PART_BYTES, upload.byteSize - (part - 1) * PART_BYTES);
  // The real API needs the exact length before it opens the part in its store.
  const announced = Number(req.headers['content-length']);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const body = Buffer.concat(chunks);
  if (announced !== expected || body.length !== expected) {
    return no('validation_failed');
  }
  if (part === 1 && body.toString('latin1', 4, 8) !== 'ftyp') {
    state.uploads = state.uploads.filter((other) => other !== upload);
    return no('unsupported_video');
  }
  state.held += 1;
  const isWanted = await released(req, state, upload);
  state.held -= 1;
  if (!isWanted) {
    return null;
  }
  state.seen.push({ part, bytes: body.length });
  upload.receivedParts = [...new Set([...upload.receivedParts, part])].sort((a, b) => a - b);
  upload.expiresAt = inADay();
  return ok({ partNumber: part, byteSize: body.length });
}

type Video = Extract<CourseContent, { kind: 'video' }>;

/** The file that came, as watched as the one before it had to be. */
const videoOf = (upload: VideoUpload, before: CourseContent | null | undefined): Video => ({
  kind: 'video',
  url: null,
  file: {
    videoId: randomUUID(),
    fileName: upload.fileName,
    byteSize: upload.byteSize,
    contentType: 'video/mp4',
    durationSeconds: UPLOADED_SECONDS,
    uploadedAt: new Date().toISOString(),
  },
  durationSeconds: UPLOADED_SECONDS,
  completionPercent: before?.kind === 'video' ? before.completionPercent : 90,
});

/** Its place is gone, or can never take a video: nothing can go on with it, so it is over. */
function endNowhere(
  state: State,
  upload: VideoUpload,
  why: 'not_found' | 'conflict' | 'item_changed' = 'not_found',
): Answer {
  state.uploads = state.uploads.filter((other) => other !== upload);
  return no(why);
}

/** Puts a file that can be played where it is for. */
function putIn(token: string, course: Course, upload: VideoUpload): Answer {
  const place = placeOf(upload);
  if (place) {
    const title = upload.fileName.replace(/\.[^.]+$/, '');
    const content = videoOf(upload, contentAt(token, course, place));
    return ok({ ...course, uploaded: putPackage(token, course, place, { content, title }) });
  }
  course.content = videoOf(upload, course.content);
  return ok(course);
}

/** Why a file that is all there still goes nowhere, for good. Null when it goes in. */
function refusedFor(
  token: string,
  state: State,
  course: Course,
  upload: VideoUpload,
): 'not_found' | 'conflict' | 'item_changed' | null {
  const place = placeOf(upload);
  if (!place) {
    return isDivided(token, course.id) ? 'conflict' : null;
  }
  const refusal = placeRefusal(token, course, place, 'video');
  if (refusal || place.kind === 'modules') {
    return refusal;
  }
  const isSame = state.replaces.get(upload.uploadId) === playedAt(token, course, place);
  return isSame ? null : 'item_changed';
}

function complete(
  token: string,
  state: State,
  upload: VideoUpload,
  query: URLSearchParams,
): Answer {
  const course = courseNow(token, upload.courseId);
  const refusal = course ? refusedFor(token, state, course, upload) : 'not_found';
  if (!course || refusal === 'not_found') {
    return endNowhere(state, upload);
  }
  if (upload.receivedParts.length < upload.partCount) {
    return no('conflict');
  }
  if (refusal) {
    return endNowhere(state, upload, refusal);
  }
  const waits = liveUnseen(course, query);
  if (waits) {
    return waits;
  }
  state.uploads = state.uploads.filter((other) => other !== upload);
  if (state.unreadable) {
    return no('video_unreadable');
  }
  const done = putIn(token, course, upload);
  state.finished.set(upload.uploadId, done);
  return done;
}

// Restored, a course does not have the uploads again that were not finished.
whenDeleted((token, courseId) => {
  const state = stateFor(token);
  state.uploads = state.uploads.filter((upload) => upload.courseId !== courseId);
});

function finishAll(token: string, state: State): void {
  for (const upload of state.uploads) {
    upload.receivedParts = Array.from({ length: upload.partCount }, (_, index) => index + 1);
    complete(token, state, upload, new URLSearchParams());
  }
}

function stall({ uploads }: State): void {
  for (const upload of uploads) {
    upload.state = 'completing';
    upload.receivedParts = Array.from({ length: upload.partCount }, (_, index) => index + 1);
    upload.expiresAt = new Date(Date.now() + DAY_MS - STALLED_MS).toISOString();
  }
}

async function answerOne(
  req: IncomingMessage,
  token: string,
  state: State,
  [, uploadId, verb, part]: readonly (string | undefined)[],
): Promise<Answer | null> {
  const upload = state.uploads.find((candidate) => candidate.uploadId === uploadId);
  if (!upload) {
    const done = verb === 'complete' ? state.finished.get(uploadId ?? '') : undefined;
    return done ?? no('not_found');
  }
  if (part !== undefined) {
    return takePart(req, state, upload, Number(part));
  }
  if (verb === 'complete') {
    return complete(token, state, upload, new URL(req.url ?? '', 'http://mock').searchParams);
  }
  if (req.method === 'DELETE') {
    state.uploads = state.uploads.filter((other) => other !== upload);
    return ok({ uploadId });
  }
  return ok(upload);
}

async function answerCourse(
  req: IncomingMessage,
  token: string,
  state: State,
  target: Target,
): Promise<Answer> {
  const { courseId, place } = target;
  const course = courseNow(token, courseId);
  if (!course) {
    return no('not_found');
  }
  if (req.method !== 'POST') {
    return ok({ items: state.uploads.filter((upload) => upload.courseId === courseId) });
  }
  const refusal = place
    ? placeRefusal(token, course, place, 'video')
    : isDivided(token, courseId) && 'conflict';
  if (refusal) {
    return no(refusal);
  }
  const upload = start(state, target, (await readJson(req)) as Partial<VideoUpload>);
  if (!upload) {
    return no('payload_too_large');
  }
  state.replaces.set(upload.uploadId, playedAt(token, course, place));
  return ok(upload, 201);
}

/** The company has used all the storage it may. */
const FULL: ErrorBody = {
  error: {
    code: 'company_storage_limit',
    message: 'mock company_storage_limit: this text must never reach the page',
    limit: 500,
    requestId: BROKEN_REQUEST_ID,
  },
};
const FAILED = {
  storage: no('storage_unavailable'),
  full: { status: 409, body: FULL },
  signed_out: no('unauthenticated'),
} satisfies Record<string, Answer>;

async function answer(req: IncomingMessage, url: URL): Promise<Answer | null> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  const state = stateFor(token);
  if (state.failure !== null) {
    return state.failure === 'down' ? null : FAILED[state.failure];
  }
  if (!permissionsNow(token).includes('courses.manage')) {
    return no('forbidden');
  }
  const one = ONE.exec(url.pathname);
  return one
    ? answerOne(req, token, state, one)
    : answerCourse(req, token, state, targetOf(url.pathname));
}

function control(token: string, state: State, command: UploadsControl): void {
  switch (command.op) {
    case 'hold':
      state.hold = command.after;
      break;
    case 'fail':
      state.failure = command.mode;
      break;
    case 'limit':
      state.limit = command.bytes;
      break;
    case 'unreadable':
      state.unreadable = true;
      break;
    case 'expire':
      state.uploads = [];
      break;
    case 'finish':
      finishAll(token, state);
      break;
    case 'stall':
      stall(state);
  }
}

export const isUploadsPath = (pathname: string): boolean =>
  /^\/(__uploads|video-uploads)(\/|$)/.test(pathname) || OF_COURSE.test(pathname);

/** Answers one upload request, or one of a test's control requests. */
export async function answerUploads(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = url.searchParams.get('token') ?? '';
  const state = stateFor(token);
  if (url.pathname === LOG_PATH) {
    send(res, ok({ seen: state.seen, held: state.held }));
    return;
  }
  if (url.pathname === CONTROL_PATH) {
    control(token, state, (await readJson(req)) as UploadsControl);
    send(res, ok({ status: 'ok' }));
    return;
  }
  // A browser that goes away in the middle of a part is a case to serve, not a crash.
  const result = await answer(req, url).catch(() => null);
  if (result === null) {
    req.socket.destroy();
  } else {
    send(res, result);
  }
}
