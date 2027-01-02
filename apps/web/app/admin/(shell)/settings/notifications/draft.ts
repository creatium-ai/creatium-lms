import type {
  NotificationGroup,
  NotificationPeople,
  CreateNotificationBody,
} from '@open-lms/contracts';
import type { Audience } from '../../courses/_actions/assign';
import type { CoursePick } from '../../courses/_actions/find-courses';
import { future, countPeople, momentOf } from './copy';

export const everyone = 'everyone';
export const people = 'people';
export const group = 'group';
export const team = 'team';
export const course = 'course';

export type Person = NotificationPeople['items'][number];

export interface Draft {
  title: string;
  message: string;
  kind: CreateNotificationBody['audience']['kind'];
  people: Person[];
  group: NotificationGroup | null;
  pendingGroupId?: string;
  team: Audience | null;
  course: CoursePick | null;
  linking: boolean;
  link: CoursePick | null;
  later: boolean;
  local: string;
}

const empty = '';
export const blank: Draft = {
  title: empty,
  message: empty,
  kind: everyone,
  people: [],
  group: null,
  team: null,
  course: null,
  linking: false,
  link: null,
  later: false,
  local: empty,
};

export type Fields = {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  disabled: boolean;
};

function audienceOf(draft: Draft) {
  const { kind } = draft;
  if (kind === everyone) {
    return { audience: { kind }, name: everyone };
  }
  if (kind === people) {
    const ids = draft.people.map((person) => person.id);
    return ids.length ? { audience: { kind, ids }, name: countPeople(ids.length) } : null;
  }
  const selected = draft[kind];
  if (!selected) {
    return null;
  }
  const name = 'title' in selected ? `people on ${selected.title}` : selected.name;
  if (kind === group) {
    return { audience: { kind, id: selected.id, name }, name };
  }
  return { audience: { kind, id: selected.id }, name };
}

const days90 = 90 * 86400000;
export function schedule(local: string, now: number) {
  const date = new Date(local);
  const ms = date.getTime();
  if (!Number.isFinite(ms) || ms <= now || ms - now > days90) {
    return null;
  }
  // A skipped hour when clocks move forward would otherwise silently move the send.
  const wall = new Date(ms - date.getTimezoneOffset() * 60000);
  return wall.toISOString().slice(0, 16) === local ? date.toISOString() : null;
}

export interface Ready {
  body: CreateNotificationBody;
  question: string;
}

export function prepare(draft: Draft): Ready | string {
  const title = draft.title.trim();
  const message = draft.message.trim();
  if (!title || !message) {
    return 'Enter a title and message.';
  }
  const target = audienceOf(draft);
  if (!target) {
    return draft.kind === people ? 'Choose at least one person.' : `Choose a ${draft.kind}.`;
  }
  const body: CreateNotificationBody = { title, message, audience: target.audience };
  if (draft.linking) {
    if (!draft.link) {
      return 'Choose a course to link or remove the link.';
    }
    body.courseId = draft.link.id;
  }
  if (draft.later) {
    const time = schedule(draft.local, Date.now());
    if (!time) {
      return future;
    }
    body.sendAt = time;
  }
  const question = body.sendAt
    ? `Schedule for ${target.name}: ${momentOf(body.sendAt)}?`
    : `Send to ${target.name}?`;
  return { body, question };
}
