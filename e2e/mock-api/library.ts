// The library routes of the mock API: the same paths, statuses and error codes as the real one.
// Each access token has its own copy, so tests do not see each other.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AddLibraryItemBody,
  Course,
  LibraryItem,
  UpdateLibraryItemBody,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { withFile } from './lesson-files.ts';
import { LIBRARY_ITEMS, manyLinks, packageItems } from './library-data.ts';
import { madeOnce } from './made-once.ts';
import { withAddress } from './lti-tools.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

/** What a test can make the library do for one token (see helpers/library-api.ts). */
export type LibraryControl =
  | { op: 'fail'; on: boolean }
  | { op: 'empty' }
  | { op: 'packages' }
  /** Puts this many links on top of what is there. */
  | { op: 'fill'; count: number }
  /** Someone else archives an item, so a course can no longer take it. */
  | { op: 'archive'; title: string };

interface State {
  items: LibraryItem[];
  /** Nothing was uploaded either. */
  empty: boolean;
  broken: boolean;
}

const PATH = '/library-items';
/** One item, and what to do with it when it is not changed itself. */
const ONE = /^\/library-items\/([^/]+)(?:\/(archive|restore))?$/;
const CONTROL_PATH = '/__library/control';
const CREATED = 201;
const DEFAULT_LIMIT = 25;
const states = new Map<string, State>();

function stateFor(token: string): State {
  const known = states.get(token);
  if (known) {
    return known;
  }
  const fresh: State = { items: [...LIBRARY_ITEMS], empty: false, broken: false };
  states.set(token, fresh);
  return fresh;
}

/** An uploaded video, and how many courses have it in a module. */
interface UploadedCourse {
  course: Course;
  usedInCourses: number;
}
let uploadedNow: (token: string) => UploadedCourse[] = () => [];
/** The courses hand over how to read them: they already import from here. */
export const readUploadsWith = (read: typeof uploadedNow): void => {
  uploadedNow = read;
};

/** The uploaded videos as the real list has them: each is a course of its own. */
const uploads = (token: string): LibraryItem[] =>
  uploadedNow(token).map(({ course, usedInCourses }) => ({
    id: course.id,
    courseId: course.id,
    title: course.title,
    description: course.description,
    content: course.content as LibraryItem['content'],
    thumbnailUrl: course.thumbnailUrl,
    coverPhoto: course.coverPhoto,
    coverVersion: course.coverVersion,
    usedInCourses,
    archivedAt: null,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  }));

/** A link that is a video counts as one, as in the real API. */
function shownAs(content: LibraryItem['content']): string {
  const activity = content.kind === 'link' ? content.activity : undefined;
  return activity && ['video', 'coach', 'roleplay'].includes(activity) ? activity : content.kind;
}

const reusable = ({ content }: LibraryItem): boolean =>
  content.kind === 'scorm' || content.kind === 'cmi5';

/** One page, newest first. The cursor is the place to start from. */
function list({ items, empty }: State, token: string, query: URLSearchParams): Answer {
  const search = query.get('search')?.toLowerCase() ?? '';
  const kind = query.get('kind');
  const forCourse = query.get('forCourse') === 'true';
  const archived = query.get('archived') === 'true';
  const kept = items.filter((item) => (item.archivedAt !== null) === archived);
  const listed = [...kept, ...(archived || empty ? [] : uploads(token))];
  const newest = listed.sort((one, other) => other.createdAt.localeCompare(one.createdAt));
  const found = newest.filter(
    ({ title, content }) =>
      title.toLowerCase().includes(search) &&
      (kind === null || shownAs(content) === kind) &&
      (!forCourse || ['link', 'video', 'file', 'lti'].includes(content.kind)),
  );
  const start = Number(query.get('cursor') ?? 0);
  const end = start + Number(query.get('limit') ?? DEFAULT_LIMIT);
  const nextCursor = end < found.length ? String(end) : null;
  return {
    status: 200,
    body: {
      items: found.slice(start, end),
      nextCursor,
      total: found.length,
      ...(!forCourse ? { hasPackageItems: items.some(reusable) } : {}),
    },
  };
}

/** What an item of a course copies from the library, or undefined when it is not there. */
export const libraryContent = (token: string, id: string): LibraryItem['content'] | undefined =>
  [...stateFor(token).items, ...uploads(token)].find(
    (item) => item.id === id && item.archivedAt === null && !reusable(item),
  )?.content;

type NewContent = AddLibraryItemBody['content'];
/** Undefined for a file this company does not have. */
function stored(token: string, content: NewContent): LibraryItem['content'] | undefined {
  if (content.kind === 'lti') {
    return withAddress(content);
  }
  return content.kind === 'video'
    ? { ...content, file: null }
    : (withFile(token, content) as LibraryItem['content'] | undefined);
}
const goneFile = (): Answer =>
  failure('not_found', [{ path: 'content.fileId', message: 'mock: no such file' }]);

function add(state: State, token: string, { key, ...body }: AddLibraryItemBody): Answer {
  const content = stored(token, body.content);
  if (!content) {
    return goneFile();
  }
  const item = madeOnce(state.items, key && `${token} ${key}`, () => {
    const now = new Date().toISOString();
    const made: LibraryItem = {
      ...body,
      content,
      id: randomUUID(),
      usedInCourses: 0,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.items.unshift(made);
    return made;
  });
  return { status: CREATED, body: item };
}

/** Keeps an uploaded package. The same key again answers with the first one. */
export const keepPackage = (
  token: string,
  key: string,
  kind: 'scorm' | 'cmi5',
  title: string,
): LibraryItem => {
  const { items } = stateFor(token);
  return madeOnce(items, `${token} ${key}`, () => {
    const now = new Date().toISOString();
    const item: LibraryItem = {
      id: randomUUID(),
      title,
      description: null,
      content: { kind },
      thumbnailUrl: null,
      usedInCourses: 0,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    items.unshift(item);
    return item;
  });
};

type KeptPackage = LibraryItem & { content: { kind: 'scorm' | 'cmi5' } };

/** The package with this id, unless it was archived. */
export const keptPackage = (token: string, id: string): KeptPackage | undefined =>
  stateFor(token).items.find(
    (item): item is KeptPackage =>
      item.id === id && item.archivedAt === null && ['scorm', 'cmi5'].includes(item.content.kind),
  );

const isStale = (item: LibraryItem, seen: string | undefined): boolean =>
  seen !== undefined && seen !== item.updatedAt;

function read({ items }: State, pathname: string): Answer {
  const item = items.find(({ id }) => id === ONE.exec(pathname)?.[1]);
  return item ? { status: 200, body: item } : failure('not_found');
}

const stateNow = (action: string | undefined, now: string): Partial<LibraryItem> =>
  action ? { archivedAt: action === 'archive' ? now : null } : {};

/** Changes one item in place: its fields, or whether it is offered. */
function changeMethod(item: LibraryItem, action: string | undefined): 'POST' | 'PATCH' | null {
  if (action) {
    return 'POST';
  }
  return reusable(item) ? null : 'PATCH';
}

async function change(
  state: State,
  token: string,
  req: IncomingMessage,
  pathname: string,
): Promise<Answer> {
  const [, id, action] = ONE.exec(pathname) ?? [];
  const at = state.items.findIndex((item) => item.id === id);
  const item = state.items[at];
  if (!item || req.method !== changeMethod(item, action)) {
    return failure('not_found');
  }
  const now = new Date().toISOString();
  const { content, seenUpdatedAt, ...fields } = action
    ? {}
    : ((await readJson(req)) as UpdateLibraryItemBody);
  if (isStale(item, seenUpdatedAt)) {
    return failure('conflict');
  }
  const kept = content ? stored(token, content) : item.content;
  if (!kept) {
    return goneFile();
  }
  const next: LibraryItem = {
    ...item,
    ...fields,
    content: kept,
    ...stateNow(action, now),
    updatedAt: now,
  };
  state.items[at] = next;
  return { status: 200, body: next };
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const state = stateFor(caller.token);
  if (state.broken) {
    return failure('internal');
  }
  if (!permissionsNow(caller.token).includes('courses.manage')) {
    return failure('forbidden');
  }
  if (url.pathname !== PATH) {
    if (req.method === 'GET') {
      return read(state, url.pathname);
    }
    return change(state, caller.token, req, url.pathname);
  }
  return req.method === 'POST'
    ? add(state, caller.token, (await readJson(req)) as AddLibraryItemBody)
    : list(state, caller.token, url.searchParams);
}

type Command<Op> = Extract<LibraryControl, { op: Op }>;

const CHANGES: { [Op in LibraryControl['op']]: (state: State, command: Command<Op>) => void } = {
  fail: (state, { on }) => {
    state.broken = on;
  },
  empty: (state) => {
    state.items = [];
    state.empty = true;
  },
  packages: (state) => {
    state.items = [...packageItems(), ...state.items];
  },
  fill: (state, { count }) => {
    state.items = [...manyLinks(count), ...state.items];
  },
  archive: (state, { title }) => {
    state.items = state.items.filter((item) => item.title !== title);
  },
};

async function control(req: IncomingMessage, url: URL): Promise<Answer> {
  const state = stateFor(url.searchParams.get('token') ?? '');
  const command = (await readJson(req)) as LibraryControl;
  CHANGES[command.op](state, command as never);
  return { status: 200, body: { status: 'ok' } };
}

export const isLibraryPath = (pathname: string): boolean =>
  /^\/(__library|library-items)(\/|$)/.test(pathname);

/** Answers one library request, or one of a test's control requests. */
export async function answerLibrary(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, url.pathname === CONTROL_PATH ? await control(req, url) : await answer(req, url));
}
