// What people get for something they finished, or from an admin: the same paths, permissions and
// conflicts as the real routes. Everyone who signs in within one test shares one list. There is
// none at first, and no course gives one here: an admin gives them by hand.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BadgeChangesBody, NewBadgeBody, type Badge, type BadgeGoal } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { peopleNow, permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Kept extends Omit<Badge, 'people'> {
  key: string;
  /** Who has it, and since when. */
  held: Map<string, { id: string; at: string }>;
  wasGiven: boolean;
}

const ADMIN = '/badges';
const MINE = '/me/badges';
const NOTHING: Answer = { status: 204, body: null };
const lists = new Map<string, Kept[]>();
const ok = (body: unknown, status = 200): Answer => ({ status, body });
const at = (path: string) => [{ path, message: 'mock' }];
const conflict = (path: string): Answer => failure('conflict', at(path));
const invalid = (): Answer => failure('validation_failed', at('body'));

function listOf(token: string): Kept[] {
  const key = keyOf(token);
  const list = lists.get(key) ?? [];
  lists.set(key, list);
  return list;
}

const named = (goal: BadgeGoal): Badge['goal'] =>
  goal.kind === 'hand' ? goal : { ...goal, title: 'Something to finish' };
const forAdmin = ({ key: _key, wasGiven: _given, held, ...badge }: Kept): Badge => ({
  ...badge,
  people: held.size,
});

function create(list: Kept[], body: unknown): Answer {
  const input = NewBadgeBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { key, goal, ...given } = input.data;
  const made = list.find((badge) => badge.key === key);
  if (made) {
    return ok(forAdmin(made), 201);
  }
  const more = { id: randomUUID(), key, goal: named(goal), active: true, revision: 0 };
  const badge: Kept = { ...given, ...more, held: new Map(), wasGiven: false };
  list.push(badge);
  return ok(forAdmin(badge), 201);
}

function change(badge: Kept, body: unknown): Answer {
  const input = BadgeChangesBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { revision, goal, ...given } = input.data;
  if (revision !== badge.revision) {
    return conflict('body.revision');
  }
  Object.assign(badge, given, { goal: named(goal), revision: revision + 1 });
  return ok(forAdmin(badge));
}

/** Only one that was never given. */
function remove(list: Kept[], badge: Kept): Answer {
  if (badge.wasGiven) {
    return conflict('people');
  }
  list.splice(list.indexOf(badge), 1);
  return NOTHING;
}

function people(token: string, { held }: Kept): Answer {
  const items = peopleNow(token).flatMap(({ id, displayName, email }) => {
    const award = held.get(id);
    return award ? [{ id, name: displayName, email, givenAt: award.at, byHand: true }] : [];
  });
  return ok({ items, nextCursor: null, total: items.length });
}

function setHolder(badge: Kept, userId: string, method: string | undefined): Answer {
  if (method === 'DELETE') {
    badge.held.delete(userId);
    return NOTHING;
  }
  if (!badge.active) {
    return conflict('active');
  }
  badge.wasGiven = true;
  if (!badge.held.has(userId)) {
    badge.held.set(userId, { id: randomUUID(), at: new Date().toISOString() });
  }
  return NOTHING;
}

async function answerAdmin(
  req: IncomingMessage,
  token: string,
  [id, part, userId]: string[],
): Promise<Answer> {
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const list = listOf(token);
  const { method } = req;
  if (id === undefined) {
    return method === 'POST'
      ? create(list, await readJson(req))
      : ok({ items: list.map(forAdmin) });
  }
  const badge = list.find((one) => one.id === id);
  if (!badge) {
    return failure('not_found');
  }
  if (part === 'people') {
    return userId === undefined ? people(token, badge) : setHolder(badge, userId, method);
  }
  if (method === 'DELETE') {
    return remove(list, badge);
  }
  return method === 'PUT' ? change(badge, await readJson(req)) : ok(forAdmin(badge));
}

function answerMine(token: string, person: string): Answer {
  const items = listOf(token).flatMap(({ name, about, shape, held }) => {
    const award = held.get(person);
    return award ? [{ id: award.id, name, about, shape, givenAt: award.at }] : [];
  });
  return ok({ items });
}

export const isBadgesPath = (path: string): boolean =>
  path === MINE || path === ADMIN || path.startsWith(`${ADMIN}/`);

export async function answerBadges(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname }: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  const rest = pathname.slice(ADMIN.length).split('/').slice(1);
  const isMine = pathname === MINE;
  send(res, isMine ? answerMine(who.token, who.actorId) : await answerAdmin(req, who.token, rest));
}
