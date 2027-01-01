// Community: the same paths and statuses as the real routes, without limits on how much somebody may
// write. Everyone who signs in within one test shares the posts, and it is off at first.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  type CommunityReply,
  CommunitySettings,
  CreateCommunityPostBody,
  CreateCommunityReplyBody,
  EditCommunityBody,
  MAX_PINNED_POSTS,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { PEOPLE } from './personas.ts';

interface Written {
  id: string;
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
}
interface State {
  enabled: boolean;
  version: number;
  /** The oldest first. */
  written: Written[];
}
interface Call {
  state: State;
  me: string;
  moderates: boolean;
  method: string | undefined;
  rest: string[];
  body: unknown;
  search: string;
}

const ADMIN = '/admin/community';
const MINE = '/me/community';
const RUN = '/community';
const NOTHING: Answer = { status: 204, body: null };
const states = new Map<string, State>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const missing = (): Answer => failure('not_found');

function stateOf(token: string): State {
  const key = keyOf(token);
  const state = states.get(key) ?? { enabled: false, version: 0, written: [] };
  states.set(key, state);
  return state;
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

function list(call: Call): Answer {
  const { state, moderates, search } = call;
  const has = ({ id, title, text }: Written): boolean =>
    [title, text, ...repliesTo(state, id).map((reply) => reply.text)].some((words) =>
      words.toLowerCase().includes(search),
    );
  const rows = state.written
    .filter((one) => one.postId === null && has(one))
    .map((one) => rowOf(call, one))
    .sort((a, b) => b.activeAt.localeCompare(a.activeAt));
  const isTop = ({ pinned }: { pinned: boolean }): boolean => pinned && search === '';
  const items = rows.filter((row) => !isTop(row));
  return ok({ moderates, pinned: rows.filter(isTop), items, nextCursor: null });
}

function read(call: Call): Answer {
  const { state, me, moderates, rest } = call;
  const post = find(state, rest[0]);
  if (!post || post.postId !== null) {
    return missing();
  }
  const items = repliesTo(state, post.id).map((reply) => replyOf(reply, me));
  return ok({ ...rowOf(call, post), ...replyOf(post, me), moderates, items, nextCursor: null });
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
  const at = new Date().toISOString();
  const rules = { version: 1, closed: false, pinned: false, reporters: new Set<string>() };
  state.written.push({ title: '', ...input.data, ...rules, postId, by: me, at });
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
    return takeAway(state, one);
  }
  const input = EditCommunityBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.version !== one.version) {
    return failure('conflict');
  }
  Object.assign(one, { ...input.data, version: one.version + 1 });
  return NOTHING;
}

function forPerson(call: Call): Answer {
  const { method, rest } = call;
  if (method === 'GET') {
    return rest.length === 0 ? list(call) : read(call);
  }
  return method === 'POST' && rest[1] !== 'report' ? write(call) : changeMine(call);
}

const reportsOf = (state: State): Answer => {
  const reported = state.written.filter(({ reporters }) => reporters.size > 0);
  const items = reported.map(({ id, postId, title, text, by, at, reporters }) => ({
    ...{ id, text, at, postId: postId ?? id, title: find(state, postId ?? id)?.title ?? title },
    ...{ isReply: postId !== null, author: authorOf(by), people: reporters.size },
  }));
  return ok({ items });
};

/** `/community/reports`, `/community/posts/{id}` and what is under it. */
function forModerator(call: Call): Answer {
  const { state, method, rest } = call;
  const [area, id] = rest;
  if (method === 'GET') {
    return reportsOf(state);
  }
  const one = find(state, id);
  if (!one) {
    return missing();
  }
  if (area === 'reports') {
    one.reporters.clear();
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

const isUnder = (path: string, start: string): boolean =>
  path === start || path.startsWith(`${start}/`);
export const isCommunityPath = (path: string): boolean =>
  [ADMIN, MINE, RUN].some((start) => isUnder(path, start));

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
  const call = {
    state: stateOf(who.token),
    me: who.actorId,
    moderates: permissionsNow(who.token).includes('platform.manage'),
    method,
    rest: pathname.split('/').slice(isUnder(pathname, RUN) ? 2 : 3),
    body: method === 'PUT' || method === 'POST' ? await readJson(req) : null,
    search: (searchParams.get('search') ?? '').toLowerCase(),
  };
  send(res, answerFor(pathname, call));
}
