// What people get for something they finished, or from an admin: the same paths, permissions and
// conflicts as the real routes. Everyone who signs in within one test shares one list. There is
// none at first, and no course gives one here: an admin gives them by hand.
import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BadgeChangesBody, NewBadgeBody, type Badge, type BadgeGoal } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { answerPicture, pictureAfter } from './badge-pictures.ts';
import { keyOf } from './brand.ts';
import { peopleNow, permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Award {
  id: string;
  at: string;
  page: string | null;
  /** Their name, which the public page shows. */
  person: string;
}

interface Kept extends Omit<Badge, 'people'> {
  key: string;
  /** Who has it, since when, and the key of its public page. */
  held: Map<string, Award>;
  wasGiven: boolean;
}

const ADMIN = '/badges';
const MINE = '/me/badges';
const PUBLIC = '/public/badges/';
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
  const { key, goal, picture, ...given } = input.data;
  const made = list.find((badge) => badge.key === key);
  if (made) {
    return ok(forAdmin(made), 201);
  }
  const own = { picture: pictureAfter(null, picture), goal: named(goal) };
  const more = { id: randomUUID(), key, active: true, revision: 0 };
  const badge: Kept = { ...given, ...own, ...more, held: new Map(), wasGiven: false };
  list.push(badge);
  return ok(forAdmin(badge), 201);
}

function change(badge: Kept, body: unknown): Answer {
  const input = BadgeChangesBody.safeParse(body);
  if (!input.success) {
    return invalid();
  }
  const { revision, goal, picture, ...given } = input.data;
  if (revision !== badge.revision) {
    return conflict('body.revision');
  }
  const own = { picture: pictureAfter(badge.picture ?? null, picture), goal: named(goal) };
  Object.assign(badge, given, own, { revision: revision + 1 });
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

function setHolder(
  token: string,
  badge: Kept,
  { userId, method }: { userId: string; method: string | undefined },
): Answer {
  if (method === 'DELETE') {
    badge.held.delete(userId);
    return NOTHING;
  }
  if (!badge.active) {
    return conflict('active');
  }
  badge.wasGiven = true;
  if (!badge.held.has(userId)) {
    const person = peopleNow(token).find(({ id }) => id === userId)?.displayName ?? '';
    const at = new Date().toISOString();
    badge.held.set(userId, { id: randomUUID(), at, page: null, person });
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
    return userId === undefined
      ? people(token, badge)
      : setHolder(token, badge, { userId, method });
  }
  if (method === 'DELETE') {
    return remove(list, badge);
  }
  return method === 'PUT' ? change(badge, await readJson(req)) : ok(forAdmin(badge));
}

function answerMine(token: string, person: string): Answer {
  const items = listOf(token).flatMap(({ name, about, shape, picture, held }) => {
    const award = held.get(person);
    const mine = award && { id: award.id, givenAt: award.at, pageKey: award.page };
    return mine ? [{ ...mine, name, about, shape, picture, earnedBy: null }] : [];
  });
  return ok({ items });
}

/** Turns the public page of one of the caller's own badges on or off. */
function answerPage(token: string, person: string, { method, url }: IncomingMessage): Answer {
  const id = url?.split('/')[3];
  const award = listOf(token)
    .map(({ held }) => held.get(person))
    .find((one) => one?.id === id);
  if (!award) {
    return failure('not_found');
  }
  if (method === 'DELETE') {
    award.page = null;
    return NOTHING;
  }
  award.page ??= randomBytes(32).toString('base64url');
  return ok({ pageKey: award.page });
}

/** What anyone sees who has the address. There is no logo here. */
function answerPublic(path: string): Answer {
  const [key, part] = path.split('/');
  for (const { held, name, about, shape, picture } of [...lists.values()].flat()) {
    const award = [...held.values()].find(({ page }) => page === key);
    if (award && part === 'picture') {
      return answerPicture(picture?.version);
    }
    if (award) {
      const company = { company: 'Northwind', look: null, logo: null };
      const given = { person: award.person, givenOn: award.at.slice(0, 10) };
      return ok({ name, about, shape, picture, ...given, ...company });
    }
  }
  return failure('not_found');
}

export const isBadgesPath = (path: string): boolean =>
  path === MINE ||
  path === ADMIN ||
  path.startsWith(`${MINE}/`) ||
  path.startsWith(PUBLIC) ||
  path.startsWith(`${ADMIN}/`);

export async function answerBadges(
  req: IncomingMessage,
  res: ServerResponse,
  { pathname }: URL,
): Promise<void> {
  if (pathname.startsWith(PUBLIC)) {
    send(res, answerPublic(pathname.slice(PUBLIC.length)));
    return;
  }
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  if (pathname.startsWith(MINE)) {
    const { token, actorId } = who;
    const isList = pathname === MINE;
    send(res, isList ? answerMine(token, actorId) : answerPage(token, actorId, req));
    return;
  }
  const rest = pathname.slice(ADMIN.length).split('/').slice(1);
  send(res, await answerAdmin(req, who.token, rest));
}
