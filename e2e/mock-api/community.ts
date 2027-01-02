// Community: the same paths and statuses as the real routes, without limits on how much somebody may
// write. Everyone who signs in within one test shares the posts, and it is off at first.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type CommunityReply,
  type CommunityReport,
  CommunitySettings,
  CreateCommunityPostBody,
  CreateCommunityReplyBody,
  EditCommunityBody,
  MAX_PINNED_POSTS,
} from '@open-lms/contracts';
import { courseNow } from './admin-courses.ts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { withItems } from './courses.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { PEOPLE } from './personas.ts';
import { sessionFor } from './sessions.ts';

interface Written {
  id: string;
  /** The course whose space it is in. Null: the one of the whole company. */
  courseId: string | null;
  /** Null for a post. */
  postId: string | null;
  title: string;
  text: string;
  by: string;
  at: string;
  version: number;
  closed: boolean;
  pinned: boolean;
  reporters: Set<string>;
  /** Changed after somebody reported it. */
  changedSince: boolean;
}
/** What was deleted while it was reported. Only the list of reports has it. */
interface Kept extends Written {
  deleted: 'by_writer' | 'with_post';
}
interface State {
  enabled: boolean;
  version: number;
  /** The switch of each course where somebody used it. */
  courses: Map<string, CommunitySettings>;
  /** The oldest first. */
  written: Written[];
  kept: Kept[];
}
interface Call {
  state: State;
  me: string;
  courseId: string | null;
  titleOf: (courseId: string) => string;
  moderates: boolean;
  method: string | undefined;
  rest: string[];
  body: unknown;
  search: string;
}

const ADMIN = '/admin/community';
const MINE = '/me/community';
const RUN = '/community';
const SWITCH = /^\/courses\/([^/]+)\/discussion$/;
const NOTHING: Answer = { status: 204, body: null };
const states = new Map<string, State>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const missing = (): Answer => failure('not_found');

function stateOf(token: string): State {
  const key = keyOf(token);
  const none = { courses: new Map<string, CommunitySettings>(), written: [], kept: [] };
  const state = states.get(key) ?? { enabled: false, version: 0, ...none };
  states.set(key, state);
  return state;
}

/** Who runs the space that is asked for. A post is in the one that it was written in. */
function runsSpace(
  state: State,
  token: string,
  { courseId, postId }: Record<string, string | null>,
) {
  const id = postId ?? undefined;
  const course = (find(state, id) ?? keptOf(state, id))?.courseId ?? courseId;
  const needed = course === null ? 'platform.manage' : 'courses.manage';
  return permissionsNow(token).includes(needed);
}

function titleFor(token: string, courseId: string): string {
  const mine = withItems(sessionFor(token)?.enrolments ?? []);
  const found = mine.find(({ course }) => course.id === courseId)?.course;
  return found?.title ?? courseNow(token, courseId)?.title ?? 'A course';
}

/** What `/me` says while it is on, which the menu reads. */
export const communityMenu = (token: string) =>
  stateOf(token).enabled ? { hasCommunity: true as const } : {};

function authorOf(id: string): { name: string | null } {
  const found = Object.values(PEOPLE).find((person) => person.id === id);
  return { name: found?.displayName ?? null };
}
const repliesTo = ({ written }: State, id: string) => written.filter(({ postId }) => postId === id);
const find = ({ written }: State, id: string | undefined) => written.find((one) => one.id === id);
const keptOf = ({ kept }: State, id: string | undefined) => kept.find((one) => one.id === id);

const replyOf = (one: Written, me: string): CommunityReply => ({
  ...{ id: one.id, text: one.text, at: one.at, version: one.version },
  ...{ author: authorOf(one.by), mine: one.by === me, edited: one.version > 1 },
});
function rowOf({ state, me }: Call, one: Written) {
  const replies = repliesTo(state, one.id);
  const { id, title, at, closed, pinned, by } = one;
  return {
    ...{ id, title, at, closed, pinned, author: authorOf(by), mine: by === me },
    ...{ replies: replies.length, activeAt: replies.at(-1)?.at ?? at },
  };
}

const switchOf = ({ courses }: State, courseId: string): CommunitySettings =>
  courses.get(courseId) ?? { enabled: true, version: 0 };
const isClosed = (state: State, courseId: string | null): boolean =>
  courseId !== null && !switchOf(state, courseId).enabled;
const courseOf = ({ titleOf }: Call, id: string | null) =>
  id === null ? {} : { course: { id, title: titleOf(id) } };

function list(call: Call): Answer {
  const { state, moderates, search, courseId } = call;
  if (isClosed(state, courseId)) {
    return missing();
  }
  const has = ({ id, title, text }: Written): boolean =>
    [title, text, ...repliesTo(state, id).map((reply) => reply.text)].some((words) =>
      words.toLowerCase().includes(search),
    );
  const rows = state.written
    .filter((one) => one.postId === null && one.courseId === courseId && has(one))
    .map((one) => rowOf(call, one))
    .sort((a, b) => b.activeAt.localeCompare(a.activeAt));
  const isTop = ({ pinned }: { pinned: boolean }): boolean => pinned && search === '';
  const items = rows.filter((row) => !isTop(row));
  const pinned = rows.filter(isTop);
  return ok({ ...courseOf(call, courseId), moderates, pinned, items, nextCursor: null });
}

function read(call: Call): Answer {
  const { state, me, moderates, rest } = call;
  const post = find(state, rest[0]);
  if (!post || post.postId !== null || isClosed(state, post.courseId)) {
    return missing();
  }
  const items = repliesTo(state, post.id).map((reply) => replyOf(reply, me));
  const words = { ...rowOf(call, post), ...replyOf(post, me), ...courseOf(call, post.courseId) };
  return ok({ ...words, moderates, items, nextCursor: null });
}

function write({ state, me, body, rest }: Call): Answer {
  const [postId = null] = rest;
  const input = (postId === null ? CreateCommunityPostBody : CreateCommunityReplyBody).safeParse(
    body,
  );
  if (!input.success) {
    return failure('validation_failed');
  }
  const post = postId === null ? null : find(state, postId);
  if (post === undefined) {
    return missing();
  }
  if (post?.closed) {
    return failure('conflict');
  }
  const { courseId } = post ?? CreateCommunityPostBody.parse(body);
  const place = { courseId: courseId ?? null, postId };
  const at = new Date().toISOString();
  const rules = { version: 1, closed: false, pinned: false, reporters: new Set<string>() };
  const report = { changedSince: false };
  state.written.push({ title: '', ...input.data, ...rules, ...report, ...place, by: me, at });
  return ok({ id: input.data.id }, 201);
}

/** A post goes with its replies. */
function takeAway(state: State, { id }: Written): Answer {
  state.written = state.written.filter((one) => one.id !== id && one.postId !== id);
  return NOTHING;
}

function changeMine({ state, me, method, rest, body }: Call): Answer {
  const one = find(state, rest[0]);
  const isReport = rest[1] === 'report';
  if (!one || (one.by === me) === isReport) {
    return missing();
  }
  if (isReport) {
    one.reporters.add(me);
    return NOTHING;
  }
  if (method === 'DELETE') {
    const these = state.written.filter(({ id, postId }) => id === one.id || postId === one.id);
    for (const it of these.filter(({ reporters }) => reporters.size > 0)) {
      state.kept.push({ ...it, deleted: it.id === one.id ? 'by_writer' : 'with_post' });
    }
    return takeAway(state, one);
  }
  const input = EditCommunityBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.version !== one.version) {
    return failure('conflict');
  }
  const changedSince = one.reporters.size > 0;
  Object.assign(one, { ...input.data, version: one.version + 1, changedSince });
  return NOTHING;
}

function forPerson(call: Call): Answer {
  const { method, rest } = call;
  if (method === 'GET') {
    return rest.length === 0 ? list(call) : read(call);
  }
  return method === 'POST' && rest[1] !== 'report' ? write(call) : changeMine(call);
}

const reportOf = (state: State, one: Written | Kept): CommunityReport => {
  const { id, postId, title, text, by, at, reporters } = one;
  return {
    ...{ id, text, at, postId: postId ?? id, isReply: postId !== null, author: authorOf(by) },
    title: postId === null ? title : (find(state, postId)?.title ?? null),
    people: reporters.size,
    deleted: 'deleted' in one ? one.deleted : null,
    edited: one.changedSince,
  };
};
const reportsOf = ({ state, courseId, me }: Call): Answer => {
  const items = [...state.written, ...state.kept]
    .filter((one) => one.reporters.size > 0 && one.courseId === courseId && one.by !== me)
    .map((one) => reportOf(state, one));
  return ok({ items });
};

/** Nothing is left of it, whichever of the two is asked. */
function endKept(state: State, id: string | undefined): Answer {
  if (!keptOf(state, id)) {
    return missing();
  }
  state.kept = state.kept.filter((one) => one.id !== id);
  return NOTHING;
}

/** `/community/reports`, `/community/posts/{id}` and what is under it. */
function forModerator(call: Call): Answer {
  const { state, method, rest } = call;
  const [area, id] = rest;
  if (method === 'GET') {
    return reportsOf(call);
  }
  const one = find(state, id);
  if (!one) {
    return method === 'DELETE' ? endKept(state, id) : missing();
  }
  if (area === 'reports') {
    one.reporters.clear();
    one.changedSince = false;
    return NOTHING;
  }
  if (method === 'DELETE') {
    return takeAway(state, one);
  }
  return setFlag(call, one);
}

/** `closed` or `pinned`. */
function setFlag({ state, rest: [, , flag], body }: Call, one: Written): Answer {
  const isOn = (body as Record<string, unknown> | null)?.[flag ?? ''] === true;
  const pins = state.written.filter(({ pinned }) => pinned).length;
  if (flag === 'pinned' && isOn && pins >= MAX_PINNED_POSTS) {
    return failure('conflict');
  }
  Object.assign(one, flag === 'pinned' ? { pinned: isOn } : { closed: isOn });
  return NOTHING;
}

function settings({ state, method, body }: Call): Answer {
  if (method === 'PUT') {
    const input = CommunitySettings.safeParse(body);
    if (!input.success) {
      return failure('validation_failed');
    }
    if (input.data.version !== state.version) {
      return failure('conflict');
    }
    Object.assign(state, { enabled: input.data.enabled, version: state.version + 1 });
  }
  return ok({ enabled: state.enabled, version: state.version });
}

function courseSwitch({ state, method, body }: Call, courseId: string): Answer {
  const now = switchOf(state, courseId);
  if (method !== 'PUT') {
    return ok(now);
  }
  const input = CommunitySettings.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.version !== now.version) {
    return failure('conflict');
  }
  const next = { enabled: input.data.enabled, version: now.version + 1 };
  state.courses.set(courseId, next);
  return ok(next);
}

const isUnder = (path: string, start: string): boolean =>
  path === start || path.startsWith(`${start}/`);
export const isCommunityPath = (path: string): boolean =>
  SWITCH.test(path) || [ADMIN, MINE, RUN].some((start) => isUnder(path, start));

function answerFor(path: string, call: Call): Answer {
  const isMine = isUnder(path, MINE);
  if (!isMine && !call.moderates) {
    return failure('forbidden');
  }
  if (isUnder(path, ADMIN)) {
    return settings(call);
  }
  if (!call.state.enabled) {
    return missing();
  }
  const [, course] = SWITCH.exec(path) ?? [];
  if (course !== undefined) {
    return courseSwitch(call, course);
  }
  return isMine ? forPerson(call) : forModerator(call);
}

export async function answerCommunity(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname, searchParams }: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  const { method } = req;
  const { token } = who;
  const state = stateOf(token);
  const isRun = isUnder(pathname, RUN);
  const rest = pathname.split('/').slice(isRun ? 2 : 3);
  const courseId = SWITCH.exec(pathname)?.[1] ?? searchParams.get('courseId');
  const postId = (isRun ? rest[1] : rest[0]) ?? null;
  const call = {
    ...{ state, method, rest, courseId },
    me: who.actorId,
    titleOf: (id: string) => titleFor(token, id),
    moderates: runsSpace(state, token, { courseId, postId }),
    body: method === 'PUT' || method === 'POST' ? await readJson(req) : null,
    search: (searchParams.get('search') ?? '').toLowerCase(),
  };
  send(res, answerFor(pathname, call));
}
