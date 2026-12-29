import type { ChangeEnrolmentBody, OwnDueDate } from '@open-lms/contracts';
import { dueOf, type DueDraft } from '../_due/model';

/** What the switch and the date of the end hold. */
export interface EndDraft {
  on: boolean;
  /** "2027-01-14", as a date field gives it. */
  date: string;
}

/** Both dates of one person, as the form holds them. */
export interface Dates {
  due: DueDraft;
  end: EndDraft;
}

/** What the form goes by: the drafts, and both days exactly as they were answered. */
export interface Opened extends Dates {
  dueWas: OwnDueDate;
  endsAt: string | null;
}

export type Plan =
  | { kind: 'nothing' }
  | { kind: 'send'; body: ChangeEnrolmentBody }
  | { kind: 'wrong'; due?: 'past' | 'after_end'; end?: 'past' | 'before_due' };

const DATE_LENGTH = 10;

export const endDraftOf = (endsAt: string | null): EndDraft =>
  endsAt === null
    ? { on: false, date: '' }
    : { on: true, date: new Date(endsAt).toISOString().slice(0, DATE_LENGTH) };

const isEdited = (now: EndDraft, before: EndDraft): boolean =>
  now.on !== before.on || (now.on && now.date !== before.date);

/** The instant the switch and date stand for, worked out as a due date is. Undefined: not a day. */
function endOf({ on, date }: EndDraft, now: Date): string | null | undefined {
  if (!on) {
    return null;
  }
  const day = dueOf({ on, kind: 'fixed', date, days: '' }, now);
  return day?.kind === 'fixed' ? day.at : undefined;
}

interface Asked {
  /** Left out while the field was not touched, as is `endsAt`. */
  due?: NonNullable<ChangeEnrolmentBody['due']> | null;
  endsAt?: string | null;
}

/** The due date and end that would stand after saving. */
function fallsPast({ due, endsAt }: Asked, opened: Opened): boolean {
  const end = endsAt === undefined ? opened.endsAt : endsAt;
  const held = due ?? opened.dueWas;
  return end !== null && held.kind === 'fixed' && Date.parse(held.at) > Date.parse(end);
}

function askedOf(form: Dates, opened: Opened, now: Date): Asked | (Plan & { kind: 'wrong' }) {
  const due = isEdited(form.due, opened.due) ? dueOf(form.due, now) : undefined;
  const endsAt = isEdited(form.end, opened.end) ? endOf(form.end, now) : undefined;
  if (due === null) {
    return { kind: 'wrong', due: 'past' };
  }
  if (isEdited(form.end, opened.end) && endsAt === undefined) {
    return { kind: 'wrong', end: 'past' };
  }
  return { due: due as Asked['due'], endsAt };
}

/** What to send, going by what the form opened with: a field left alone is not sent. */
export function planDates(form: Dates, opened: Opened, now = new Date()): Plan {
  const asked = askedOf(form, opened, now);
  if ('kind' in asked) {
    return asked;
  }
  const { due, endsAt } = asked;
  if (!due && endsAt === undefined) {
    return { kind: 'nothing' };
  }
  if (fallsPast(asked, opened)) {
    return endsAt === undefined
      ? { kind: 'wrong', due: 'after_end' }
      : { kind: 'wrong', end: 'before_due' };
  }
  const end = endsAt === undefined ? {} : { endsAt, endsAtWas: opened.endsAt };
  // Each day goes with the one that was seen, so a newer one is refused and not written over.
  const dueDate = due ? { due, dueWas: opened.dueWas } : {};
  return { kind: 'send', body: { ...dueDate, ...end } };
}
