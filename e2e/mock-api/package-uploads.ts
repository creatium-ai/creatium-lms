// The package upload routes of the mock API: the same paths, statuses and error codes as the real
// one. It unpacks nothing: it only looks for the name of the file its kind of package has.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Cmi5Package, Course, ErrorBody, ErrorCode, ScormPackage } from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import {
  type PackedGroup,
  placeRefusal,
  putLessons,
  putPackage,
  type Place,
  readModules,
} from './admin-modules.ts';
import type { Answer } from './answers.ts';
import { isReplaced, putPlayed, replaceBehind } from './packages-played.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

export const MANIFEST = { scorm: 'imsmanifest.xml', cmi5: 'cmi5.xml' } as const;
type Kind = keyof typeof MANIFEST;

const STATUS = {
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  package_refused: 422,
  content_unavailable: 503,
} as const satisfies Partial<Record<ErrorCode, number>>;
type Refused = keyof typeof STATUS;

/** What a test can make the package routes do for one token (see helpers/packages-api.ts). */
export type PackagesControl =
  /** `sending`: nothing of the file is read. `checking`: all of it is, and the answer waits. */
  | { op: 'hold'; at: 'sending' | 'checking' | null }
  /** `content_unavailable` also turns `/packages/status` off. */
  | { op: 'refuse'; code: Refused | null; problems?: string[] }
  | { op: 'warn'; warnings: string[] }
  /** The next SCORM packages for a module hold these lessons. */
  | { op: 'pack'; groups: PackedGroup[] }
  /** The next SCORM packages are content packages: pages with a menu, in which nothing reports. */
  | { op: 'pages'; on: boolean }
  /** The server keeps packages in the library too (LIBRARY_PACKAGES). */
  | { op: 'library'; on: boolean }
  /** Another admin replaces the package of a lesson, or of a course that is one part. */
  | { op: 'replace'; id: string; title: string };

export interface PackageSeen {
  kind: Kind;
  bytes: number;
  type: string | undefined;
}
interface Upload {
  courseId: string;
  kind: Kind;
  /** Left out for the package of a whole course. */
  place: Place | null;
  /** The package its page showed. Null when it does not say. */
  seen: string | null;
}
interface State {
  hold: Extract<PackagesControl, { op: 'hold' }>['at'];
  refuse: { code: Refused; problems: string[] } | null;
  warnings: string[];
  groups: PackedGroup[];
  pages: boolean;
  library: boolean;
  versions: Map<string, number>;
  seen: PackageSeen[];
  /** Uploads whose sender went away before the answer. */
  cut: number;
}

const CONTROL_PATH = '/__packages/control';
const LOG_PATH = '/__packages/log';
const STATUS_PATH = '/packages/status';
const UPLOAD = /^\/courses\/([^/]+)\/(?:(modules|items)\/([^/]+)\/)?(scorm|cmi5)-package$/;
const TITLE = 'Working at height, the basics';
const LOOK_AGAIN_MS = 50;
const CREATED = 201;
/** The list of names is at the end of a zip. */
const TAIL_BYTES = 64 * 1024;
const states = new Map<string, State>();

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh: State = {
    hold: null,
    refuse: null,
    warnings: [],
    groups: [],
    pages: false,
    library: false,
    versions: new Map(),
    seen: [],
    cut: 0,
  };
  states.set(token, fresh);
  return fresh;
}

export function no(code: Refused, problems: readonly string[] = []): Answer {
  const message = `mock ${code}: this text must never reach the page`;
  const details = problems.map((path) => ({ path, message }));
  const body: ErrorBody = {
    error: { code, message, requestId: 'mock-package', ...(problems.length > 0 && { details }) },
  };
  return { status: STATUS[code], body };
}

/** Waits while a test holds this step. False when the browser gave up meanwhile. */
async function released(req: IncomingMessage, state: State, step: State['hold']): Promise<boolean> {
  while (state.hold === step) {
    if (req.socket.destroyed) {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
  return !req.socket.destroyed;
}

export const libraryTakesPackages = (token: string): boolean => stateFor(token).library;

/** Reads a whole package. The end of it names what is inside. */
export async function readPackage(req: IncomingMessage): Promise<{ bytes: number; tail: string }> {
  let bytes = 0;
  let tail = Buffer.alloc(0);
  for await (const chunk of req) {
    bytes += (chunk as Buffer).length;
    tail = Buffer.concat([tail, chunk as Buffer]).subarray(-TAIL_BYTES);
  }
  return { bytes, tail: tail.toString('latin1') };
}

/** `owner`: the course or the item whose package it is. Each counts its own versions. */
function added(
  state: State,
  courseId: string,
  kind: Kind,
  owner = courseId,
): ScormPackage | Cmi5Package {
  const version = (state.versions.get(owner) ?? 0) + 1;
  state.versions.set(owner, version);
  const scormVersion: ScormPackage['scormVersion'] = state.pages ? 'ims' : '2004';
  return {
    id: randomUUID(),
    courseId,
    version,
    title: TITLE,
    fileCount: 48,
    totalBytes: 12 * 1024 * 1024,
    warnings: state.warnings,
    createdAt: new Date().toISOString(),
    ...(kind === 'scorm' ? { scormVersion } : {}),
  };
}

/** Puts a package that was taken in its place, and gives the answer to it. */
function putIn(state: State, token: string, course: Course, { kind, place }: Upload): unknown {
  if (!place) {
    course.content = { kind };
    course.updatedAt = new Date().toISOString();
    const whole = added(state, course.id, kind);
    putPlayed(token, course.id, whole);
    return whole;
  }
  const untracked = kind === 'scorm' && state.pages;
  const isPacked = place.kind === 'modules' && kind === 'scorm' && state.groups.length > 0;
  const put: { itemId: string; itemIds?: string[] } = isPacked
    ? putLessons(token, course, place.id, state.groups)
    : putPackage(token, course, place, {
        content: untracked ? { kind, untracked } : { kind },
        title: TITLE,
      });
  const uploaded = added(state, course.id, kind, put.itemId);
  for (const id of put.itemIds ?? [put.itemId]) {
    putPlayed(token, id, uploaded);
  }
  return { ...put, package: uploaded, course: readModules(token, course, false) };
}

/** Why a package cannot go there now. */
function refusalAt(token: string, course: Course, { kind, place, seen }: Upload): Answer | null {
  const refusal = place && placeRefusal(token, course, place, kind);
  if (refusal) {
    return no(refusal);
  }
  const isNew = place?.kind === 'modules';
  const now = readModules(token, course, false);
  return !isNew && isReplaced(token, now, place?.id ?? course.id, seen)
    ? no('conflict', ['package'])
    : null;
}

async function take(req: IncomingMessage, token: string, upload: Upload): Promise<Answer | null> {
  const { courseId, kind } = upload;
  const state = stateFor(token);
  const course = courseNow(token, courseId);
  if (!permissionsNow(token).includes('courses.manage')) {
    return no('forbidden');
  }
  if (!course) {
    return no('not_found');
  }
  const refusal = refusalAt(token, course, upload);
  if (refusal) {
    return refusal;
  }
  if (!(await released(req, state, 'sending'))) {
    return null;
  }
  const { bytes, tail } = await readPackage(req);
  state.seen.push({ kind, bytes, type: req.headers['content-type'] });
  if (!(await released(req, state, 'checking'))) {
    return null;
  }
  if (state.refuse) {
    return no(state.refuse.code, state.refuse.problems);
  }
  if (!tail.includes(MANIFEST[kind])) {
    return no('package_refused', ['no_manifest']);
  }
  // It was asked before the file came, and that takes a while.
  return (
    refusalAt(token, course, upload) ?? {
      status: CREATED,
      body: putIn(state, token, course, upload),
    }
  );
}

function statusFor(token: string): Answer {
  return permissionsNow(token).includes('courses.manage')
    ? {
        status: 200,
        body: {
          configured: stateFor(token).refuse?.code !== 'content_unavailable',
          library: libraryTakesPackages(token),
        },
      }
    : no('forbidden');
}

function control(token: string, state: State, command: PackagesControl): void {
  if (command.op === 'hold') {
    state.hold = command.at;
  } else if (command.op === 'warn') {
    state.warnings = command.warnings;
  } else if (command.op === 'pack') {
    state.groups = command.groups;
  } else if (command.op === 'pages') {
    state.pages = command.on;
  } else if (command.op === 'library') {
    state.library = command.on;
  } else if (command.op === 'replace') {
    replaceBehind(token, command.id, command.title);
  } else {
    const { code, problems = [] } = command;
    state.refuse = code === null ? null : { code, problems };
  }
}

// Not all of `/__packages/`: the lessons themselves live there too (see package-content.ts).
export const isPackagesPath = (pathname: string): boolean =>
  [CONTROL_PATH, LOG_PATH, STATUS_PATH].includes(pathname) || UPLOAD.test(pathname);

function uploadOf({ pathname, searchParams }: URL): Upload {
  const [, courseId = '', where, id = '', kind] = UPLOAD.exec(pathname) ?? [];
  const place = where ? { kind: where as Place['kind'], id } : null;
  return { courseId, kind: kind as Kind, place, seen: searchParams.get('seenPackage') };
}

/** Answers one package upload, or one of a test's control requests. */
export async function answerPackages(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const token = url.searchParams.get('token') ?? '';
  const state = stateFor(token);
  if (url.pathname === LOG_PATH) {
    send(res, { status: 200, body: { seen: state.seen, cut: state.cut } });
    return;
  }
  if (url.pathname === CONTROL_PATH) {
    control(token, state, (await readJson(req)) as PackagesControl);
    send(res, { status: 200, body: { status: 'ok' } });
    return;
  }
  const caller = whoCalls(req);
  if (url.pathname === STATUS_PATH) {
    send(res, 'status' in caller ? personaFailure(caller) : statusFor(caller.token));
    return;
  }
  // A browser that goes away in the middle of a file is a case to serve, not a crash.
  const result =
    'status' in caller
      ? personaFailure(caller)
      : await take(req, caller.token, uploadOf(url)).catch(() => null);
  if (result === null) {
    stateFor('status' in caller ? '' : caller.token).cut += 1;
    req.socket.destroy();
  } else {
    send(res, result);
  }
}
