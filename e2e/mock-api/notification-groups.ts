import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  SaveNotificationGroup,
  RenameNotificationGroup,
  NotificationPeopleQuery,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { keyOf } from './brand.ts';
import { readJson } from './people.ts';
import { PEOPLE } from './personas.ts';

const sales = 'Sales';
const names = ['Rin Vale', 'Sol Day', 'Nia Wren', 'Uma Reed', 'Joss Park'];
const classList = Array.from({ length: 26 }, (_, i) => 'Class member ' + (i + 1));
export const directory = [...names, ...classList].map((name, i) => ({
  id: i === 0 ? PEOPLE.learner.id : randomUUID(),
  name,
  email: `learner${i + 1}@example.test`,
  team: i < 3 ? sales : 'Support',
}));
type Group = { name: string; ids: string[]; id: string };
const saved = new Map<string, Group[]>();
export function groupsOf(token: string) {
  const key = keyOf(token);
  const list = saved.get(key) ?? [];
  saved.set(key, list);
  return list;
}
const named = ({ id, name }: Group) => ({ id, name });
const missing = 'not_found';
const invalid = 'validation_failed';
export async function groupReply(
  req: IncomingMessage,
  token: string,
  id?: string,
): Promise<Answer> {
  const list = groupsOf(token);
  if (req.method === 'GET') {
    return { status: 200, body: { items: list.map(named) } };
  }
  const group = list.find((item) => item.id === id);
  if (id && !group) {
    return failure(missing);
  }
  if (req.method === 'DELETE') {
    saved.set(
      keyOf(token),
      list.filter((item) => item.id !== id),
    );
    return { status: 204, body: null };
  }
  return save(list, group, await readJson(req));
}
function save(list: Group[], group: Group | undefined, body: unknown): Answer {
  const id = group?.id;
  const parsed = (id ? RenameNotificationGroup : SaveNotificationGroup).safeParse(body);
  if (!parsed.success) {
    return failure(invalid);
  }
  const { name } = parsed.data;
  if (list.some((g) => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) {
    return failure('conflict');
  }
  if (group) {
    group.name = name;
    return { status: 200, body: named(group) };
  }
  if (list.length >= 50) {
    return failure('conflict');
  }
  const item = { id: randomUUID(), ...SaveNotificationGroup.parse(body) };
  list.push(item);
  return { status: 201, body: named(item) };
}

export function peopleReply(url: URL): Answer {
  const parsed = NotificationPeopleQuery.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return failure(invalid);
  }
  const { search = '', cursor, matches, progress, teamId } = parsed.data;
  const limit = matches === 'all' ? 500 : parsed.data.limit;
  const start = Number(cursor ?? 0);
  const stages = ['not_started', 'started', 'finished'];
  const rows = directory.filter(
    (p, i) =>
      (p.name + ' ' + p.email).toLowerCase().includes(search.toLowerCase()) &&
      (!teamId || p.team === sales) &&
      (!progress || progress === stages[i % 3]),
  );
  const items = rows.slice(start, start + limit);
  return {
    status: 200,
    body: {
      items,
      total: matches ? rows.length : undefined,
      nextCursor: start + limit < rows.length ? String(start + limit) : null,
    },
  };
}

export function openedByTeam(ids: string[], opened: Set<string>) {
  const members = directory.filter((p) => ids.includes(p.id));
  const teams = new Set(members.map((p) => p.team));
  return [...teams].flatMap((name) => {
    const team = members.filter((p) => p.team === name);
    const count = team.filter((p) => opened.has(p.id)).length;
    return team.length < 3
      ? []
      : [{ name, path: '', percent: Math.round((100 * count) / team.length) }];
  });
}
export function reminderState(
  row: { reminded?: boolean; reminder?: boolean; opened: Set<string>; at: string },
  recipients: number,
) {
  if (row.reminded) {
    return 'sent';
  }
  if (row.reminder || row.opened.size === recipients) {
    return 'none';
  }
  return Date.now() - Date.parse(row.at) < 86400000 ? 'early' : 'ready';
}
