// Messages between the learner and the author of their course: the same paths and statuses as the
// real routes, without the rules of who may write to whom. Everyone who signs in within one test
// shares them, and they are off at first.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MessageSettingsBody, SendMessageBody } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';
import { PEOPLE } from './personas.ts';

interface Line {
  id: string;
  from: string;
  text: string | null;
  at: string;
}
interface State {
  enabled: boolean;
  version: number;
  lines: Line[];
  /** The newest message each of the two has read. */
  read: Map<string, string>;
  off: Set<string>;
  blocked: Set<string>;
  reports: { id: string; reporter: string; about: string; at: string; lines: Line[] }[];
}
interface Call {
  state: State;
  me: string;
  method: string | undefined;
  rest: string[];
  body: unknown;
}

const ADMIN = '/admin/messages';
const MINE = '/me/messages';
const TALK = '7d1f0a35-6a0e-4f57-9a55-2c9f5a7b1e01';
const COURSE = { id: '7d1f0a35-6a0e-4f57-9a55-2c9f5a7b1e02', title: 'Safety at work' };
const TWO = [PEOPLE.learner, PEOPLE.author];
const LINES_BEFORE = 5;
const NOTHING: Answer = { status: 204, body: null };
const states = new Map<string, State>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const missing = (): Answer => failure('not_found');

function stateOf(token: string): State {
  const key = keyOf(token);
  const state = states.get(key) ?? {
    ...{ enabled: false, version: 0, lines: [], reports: [] },
    ...{ read: new Map(), off: new Set<string>(), blocked: new Set<string>() },
  };
  states.set(key, state);
  return state;
}

export const messagesOn = (token: string): boolean => stateOf(token).enabled;

const personOf = (id: string) => {
  const found = TWO.find((person) => person.id === id);
  return { id, name: found?.displayName ?? null };
};
const otherOf = (me: string) => personOf(TWO.find(({ id }) => id !== me)?.id ?? me);
const canWrite = ({ off, blocked }: State): boolean => off.size + blocked.size === 0;
const unreadBy = ({ lines, read }: State, me: string): boolean => {
  const last = lines.filter(({ from, text }: Line) => from !== me && text !== null).at(-1);
  return last !== undefined && read.get(me) !== last.id;
};

function listFor({ state, me }: Call): Answer {
  const last = state.lines.at(-1);
  const row = last && {
    ...{ id: TALK, person: otherOf(me), text: last.text, mine: last.from === me, at: last.at },
    unread: unreadBy(state, me),
  };
  return ok({ off: state.off.has(me), items: row ? [row] : [], nextCursor: null });
}

function conversation({ state, me }: Call): Answer {
  const items = state.lines.map(({ from, ...line }) => ({ ...line, mine: from === me })).reverse();
  return state.lines.length === 0
    ? missing()
    : ok({
        ...{ person: otherOf(me), canWrite: canWrite(state), blocked: state.blocked.has(me) },
        ...{ items, nextCursor: null },
      });
}

function write({ state, me, body }: Call): Answer {
  const input = SendMessageBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  const { id, personId, text } = input.data;
  if (!canWrite(state) || personId !== otherOf(me).id) {
    return missing();
  }
  const line = { id, from: me, text, at: new Date().toISOString() };
  state.lines.push(line);
  return ok({ id, conversationId: TALK, text, at: line.at }, 201);
}

function findPeople({ me, state, rest }: Call): Answer {
  const other = otherOf(me);
  if (rest[1] !== undefined) {
    const conversationId = state.lines.length > 0 ? TALK : null;
    return rest[1] === other.id ? ok({ ...other, conversationId }) : missing();
  }
  return ok({ items: [{ ...other, leads: me === PEOPLE.learner.id }], more: false });
}

const flag = (body: unknown, name: string): boolean =>
  (body as Record<string, unknown> | null)?.[name] === true;
const mark = (set: Set<string>, me: string, on: boolean) => (on ? set.add(me) : set.delete(me));

function onLine({ state, me, method, rest }: Call): Answer {
  const at = state.lines.findIndex(({ id }) => id === rest[2]);
  const line = state.lines[at];
  if (!line || (line.from === me) !== (method === 'DELETE')) {
    return missing();
  }
  if (method === 'DELETE') {
    line.text = null;
    return NOTHING;
  }
  const lines = state.lines
    .slice(Math.max(0, at - LINES_BEFORE), at + 1)
    .map((one) => ({ ...one }));
  const now = new Date().toISOString();
  state.reports.push({ id: randomUUID(), reporter: me, about: line.from, at: now, lines });
  return NOTHING;
}

function change(call: Call): Answer {
  const { state, me, rest, body } = call;
  switch (rest[1] ?? rest[0]) {
    case 'mine':
      mark(state.off, me, !flag(body, 'on'));
      return NOTHING;
    case 'blocked':
      mark(state.blocked, me, flag(body, 'blocked'));
      return NOTHING;
    case 'read':
      state.read.set(me, String((body as { messageId?: string } | null)?.messageId));
      return NOTHING;
    default:
      return onLine(call);
  }
}

function forPerson(call: Call): Answer {
  const { state, method, rest } = call;
  if (!state.enabled) {
    return missing();
  }
  if (rest.length === 0) {
    return method === 'POST' ? write(call) : listFor(call);
  }
  if (method !== 'GET') {
    return change(call);
  }
  if (rest[0] === 'places') {
    return ok({ courses: [COURSE], team: false });
  }
  return rest[0] === 'people' ? findPeople(call) : conversation(call);
}

function forAdmin({ state, method, rest, body }: Call): Answer {
  const { reports } = state;
  const now = () => {
    const { enabled, version } = state;
    return ok({ enabled, version, reports: reports.length });
  };
  if (rest[0] === 'reports') {
    if (method === 'DELETE') {
      const at = reports.findIndex(({ id }) => id === rest[1]);
      return at < 0 ? missing() : (reports.splice(at, 1), NOTHING);
    }
    const items = reports.map(({ reporter, about, lines, ...report }) => ({
      ...{ ...report, reporter: personOf(reporter), about: personOf(about) },
      lines: lines.map(({ from, text, at }) => ({ byReporter: from === reporter, text, at })),
    }));
    return ok({ items });
  }
  if (method !== 'PUT') {
    return now();
  }
  const input = MessageSettingsBody.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  if (input.data.version !== state.version) {
    return failure('conflict');
  }
  state.enabled = input.data.enabled;
  state.version += 1;
  return now();
}

export const isMessagesPath = (path: string): boolean =>
  [ADMIN, MINE].some((start) => path === start || path.startsWith(`${start}/`));

export async function answerMessages(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  const isAdmin = url.pathname.startsWith(ADMIN);
  if (isAdmin && !permissionsNow(who.token).includes('platform.manage')) {
    send(res, failure('forbidden'));
    return;
  }
  const { method } = req;
  const body = method === 'PUT' || method === 'POST' ? await readJson(req) : null;
  const rest = url.pathname.split('/').slice(3);
  const call = { state: stateOf(who.token), me: who.actorId, method, rest, body };
  send(res, isAdmin ? forAdmin(call) : forPerson(call));
}
