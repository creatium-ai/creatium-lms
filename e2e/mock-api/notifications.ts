// What an admin sends and a learner reads: the same paths, permissions and statuses as the real
// routes. Everyone who signs in within one test shares one list, so a message arrives.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CreateNotificationBody,
  NotificationReachBody,
  type AdminNotification,
  type LearnerNotification,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import {
  directory,
  groupsOf,
  groupReply,
  peopleReply,
  openedByTeam,
  reminderState,
} from './notification-groups.ts';
import { courseNow } from './admin-courses.ts';
import { keyOf } from './brand.ts';
import { messagesOn } from './messages.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

interface Kept extends CreateNotificationBody {
  id: string;
  at: string;
  opened: Set<string>;
  ids?: string[];
  name?: string;
  reminder?: boolean;
  reminded?: boolean;
}

const ADMIN = '/admin/notifications';
const MINE = '/me/notifications';
const missing = 'not_found';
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

/** The ones with the words, and the one that was asked for. */
function wanted(list: Kept[], { searchParams }: URL): Kept[] {
  const search = searchParams.get('search')?.toLowerCase() ?? '';
  const id = searchParams.get('id');
  return list.filter(
    (item) =>
      (id === null || item.id === id) &&
      `${item.title}\n${item.message}`.toLowerCase().includes(search),
  );
}

const forAdmin = (item: Kept): AdminNotification => ({
  id: item.id,
  title: item.title,
  audience: { kind: item.audience.kind, name: item.name ?? 'Everyone' },
  sendAt: item.at,
  state: isSent(item) ? 'sent' : 'scheduled',
  recipients: isSent(item) ? (item.ids?.length ?? RECIPIENTS) : 0,
  reminder: item.reminder ?? false,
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

async function add(req: IncomingMessage, list: Kept[], token: string): Promise<Answer> {
  const read = CreateNotificationBody.safeParse(await readJson(req));
  if (!read.success) {
    return failure('validation_failed');
  }
  const at = read.data.sendAt ?? new Date().toISOString();
  const item: Kept = { ...read.data, id: randomUUID(), at, opened: new Set() };
  const audience = item.audience;
  if (audience.kind === 'people') {
    item.ids = audience.ids;
    item.name = item.ids.length === 1 ? '1 person' : item.ids.length + ' people';
  }
  if (audience.kind === 'group') {
    const group = groupsOf(token).find((g) => g.id === audience.id);
    if (!group) {
      return failure(missing);
    }
    item.ids = group.ids;
    item.name = group.name;
  }
  list.unshift(item);
  return ok(forAdmin(item), 201);
}

function cancel(list: Kept[], id: string | undefined): Answer {
  const at = list.findIndex((item) => item.id === id && !isSent(item));
  if (at < 0) {
    return failure(missing);
  }
  list.splice(at, 1);
  return NOTHING;
}

function report(list: Kept[], id: string | undefined, action: string): Answer {
  const row = list.find((item) => item.id === id && isSent(item));
  if (!row) {
    return failure(missing);
  }
  const { title, opened, recipients } = forAdmin(row);
  const reminder = reminderState(row, recipients);
  const audience = row.ids ?? directory.slice(0, RECIPIENTS).map((p) => p.id);
  if (action === 'result') {
    const teams = openedByTeam(audience, row.opened);
    const waiting = recipients - opened;
    return ok({
      title,
      opened,
      recipients,
      waiting,
      teams,
      reminder,
      ...(row.courseId && { started: 0 }),
    });
  }
  if (reminder !== 'ready') {
    return failure('conflict');
  }
  row.reminded = true;
  const ids = audience.filter((person) => !row.opened.has(person));
  const copy = {
    ...row,
    ids,
    id: randomUUID(),
    at: new Date().toISOString(),
    reminder: true,
    reminded: false,
    opened: new Set<string>(),
  };
  list.unshift(copy);
  return ok(forAdmin(copy), 201);
}

/** Only the first of the people here is on any course. */
async function reach(req: IncomingMessage, token: string): Promise<Answer> {
  const read = NotificationReachBody.safeParse(await readJson(req));
  const course = read.data && courseNow(token, read.data.courseId);
  if (!read.data || !course) {
    return failure(read.data ? missing : 'validation_failed');
  }
  const { audience } = read.data;
  const group = groupsOf(token).find((one) => 'id' in audience && one.id === audience.id);
  const all = directory.slice(0, RECIPIENTS).map((person) => person.id);
  const ids = audience.kind === 'people' ? audience.ids : (group?.ids ?? all);
  const notOnCourse = ids.filter((id) => id !== directory[0]?.id).length;
  return ok({ published: course.published, recipients: ids.length, notOnCourse });
}

async function answerAdmin(
  req: IncomingMessage,
  token: string,
  rest: string[],
  url: URL,
): Promise<Answer> {
  if (!permissionsNow(token).includes('platform.manage')) {
    return failure('forbidden');
  }
  const [id, action] = rest;
  if (id === 'people') {
    return peopleReply(url);
  }
  if (id === 'reach') {
    return reach(req, token);
  }
  if (id === 'groups') {
    return groupReply(req, token, action);
  }
  const list = listOf(token);
  if (action) {
    return report(list, id, action);
  }
  if (req.method === 'POST') {
    return add(req, list, token);
  }
  return req.method === 'DELETE'
    ? cancel(list, id)
    : ok({ items: wanted(list, url).map(forAdmin), nextCursor: null });
}

function open(items: Kept[], person: string, id?: string): Answer {
  const found = items.filter((item) => id === undefined || item.id === id);
  if (id !== undefined && found.length === 0) {
    return failure(missing);
  }
  found.forEach((item) => item.opened.add(person));
  return NOTHING;
}

function answerMine(req: IncomingMessage, url: URL, token: string, person: string): Answer {
  const rest = url.pathname.split('/').slice(3);
  const items = wanted(listOf(token), url).filter(
    (item) => isSent(item) && (!item.ids || item.ids.includes(person)),
  );
  if (req.method === 'PUT') {
    return open(items, person, rest.length > 1 ? rest[0] : undefined);
  }
  return rest[0] === 'unopened'
    ? ok({
        count: items.filter((item) => !item.opened.has(person)).length,
        ...(messagesOn(token) && { messages: true }),
      })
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
    ? await answerAdmin(req, who.token, rest, url)
    : answerMine(req, url, who.token, who.actorId);
  send(res, answer);
}
