// What an admin sends and a learner reads: the same paths, permissions and statuses as the real
// routes. Everyone who signs in within one test shares one list, so a message arrives.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CreateNotificationBody,
  type AdminNotification,
  type LearnerNotification,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Kept extends CreateNotificationBody {
  id: string;
  at: string;
  opened: Set<string>;
}

const ADMIN = '/admin/notifications';
const MINE = '/me/notifications';
const RECIPIENTS = 4;
const lists = new Map<string, Kept[]>();
const NOTHING: Answer = { status: 204, body: null };
const ok = (body: unknown, status = 200): Answer => ({ status, body });

function listOf(token: string): Kept[] {
  const key = keyOf(token);
  const list = lists.get(key) ?? [];
  lists.set(key, list);
  return list;
}

const isSent = ({ at }: Kept): boolean => Date.parse(at) <= Date.now();

const forAdmin = (item: Kept): AdminNotification => ({
  id: item.id,
  title: item.title,
  audience: { kind: item.audience.kind, name: 'Everyone' },
  sendAt: item.at,
  state: isSent(item) ? 'sent' : 'scheduled',
  recipients: isSent(item) ? RECIPIENTS : 0,
  opened: item.opened.size,
});

const forLearner = (item: Kept, person: string): LearnerNotification => ({
  id: item.id,
  title: item.title,
  message: item.message,
  when: item.at,
  opened: item.opened.has(person),
  ...(item.courseId && { courseId: item.courseId }),
});

async function add(req: IncomingMessage, list: Kept[]): Promise<Answer> {
  const read = CreateNotificationBody.safeParse(await readJson(req));
  if (!read.success) {
    return failure('validation_failed');
  }
  const at = read.data.sendAt ?? new Date().toISOString();
  const item: Kept = { ...read.data, id: randomUUID(), at, opened: new Set() };
  list.unshift(item);
  return ok(forAdmin(item), 201);
}

function cancel(list: Kept[], id: string | undefined): Answer {
  const at = list.findIndex((item) => item.id === id && !isSent(item));
  if (at < 0) {
    return failure('not_found');
  }
  list.splice(at, 1);
  return NOTHING;
}

async function answerAdmin(req: IncomingMessage, token: string, id?: string): Promise<Answer> {
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const list = listOf(token);
  if (req.method === 'POST') {
    return add(req, list);
  }
  return req.method === 'DELETE'
    ? cancel(list, id)
    : ok({ items: list.map(forAdmin), nextCursor: null });
}

function open(items: Kept[], person: string, id?: string): Answer {
  const found = items.filter((item) => id === undefined || item.id === id);
  if (id !== undefined && found.length === 0) {
    return failure('not_found');
  }
  found.forEach((item) => item.opened.add(person));
  return NOTHING;
}

function answerMine(req: IncomingMessage, token: string, person: string, rest: string[]): Answer {
  const items = listOf(token).filter(isSent);
  if (req.method === 'PUT') {
    return open(items, person, rest.length > 1 ? rest[0] : undefined);
  }
  return rest[0] === 'unopened'
    ? ok({ count: items.filter((item) => !item.opened.has(person)).length })
    : ok({ items: items.map((item) => forLearner(item, person)), nextCursor: null });
}

export const isNotificationsPath = (path: string): boolean =>
  [ADMIN, MINE].some((start) => path === start || path.startsWith(`${start}/`));

export async function answerNotifications(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const who = whoCalls(req);
  if (!('token' in who)) {
    send(res, personaFailure(who));
    return;
  }
  const rest = url.pathname.split('/').slice(3);
  const answer = url.pathname.startsWith(ADMIN)
    ? await answerAdmin(req, who.token, rest[0])
    : answerMine(req, who.token, who.actorId, rest);
  send(res, answer);
}
