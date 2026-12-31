import type { CreateNotificationBody } from '@open-lms/contracts';
import type { Audience } from '../../courses/_actions/assign';
import type { CoursePick } from '../../courses/_actions/find-courses';
import { future } from './copy';

export const everyone = 'everyone';
export const team = 'team';
export const course = 'course';

export interface Draft {
  title: string;
  message: string;
  kind: CreateNotificationBody['audience']['kind'];
  team: Audience | null;
  course: CoursePick | null;
  linking: boolean;
  link: CoursePick | null;
  later: boolean;
  local: string;
}

export const blank: Draft = {
  title: '',
  message: '',
  kind: everyone,
  team: null,
  course: null,
  linking: false,
  link: null,
  later: false,
  local: '',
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
  const selected = draft[kind];
  if (!selected) {
    return null;
  }
  const name = 'title' in selected ? `people on ${selected.title}` : selected.name;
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
    return `Choose a ${draft.kind}.`;
  }
  if (draft.linking && !draft.link) {
    return 'Choose a course to link or remove the link.';
  }
  const body: CreateNotificationBody = { title, message, audience: target.audience };
  if (draft.linking && draft.link) {
    body.courseId = draft.link.id;
  }
  if (draft.later) {
    const time = schedule(draft.local, Date.now());
    if (!time) {
      return future;
    }
    body.sendAt = time;
  }
  return { body, question: `Send to ${target.name}?` };
}
