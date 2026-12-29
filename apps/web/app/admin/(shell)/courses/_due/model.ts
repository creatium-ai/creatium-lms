import { MAX_DUE_DAYS, type DueDate } from '@open-lms/contracts';

/** What the due date fields hold while someone fills them in. */
export interface DueDraft {
  on: boolean;
  kind: 'fixed' | 'relative';
  /** "2027-01-14", as a date field gives it. */
  date: string;
  days: string;
}

export const NO_DUE: DueDraft = { on: false, kind: 'fixed', date: '', days: '' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_LENGTH = 10;
const WHOLE = /^\d+$/;
// The pages show dates in UTC, so a date lasts until it ends there.
const END_OF_DAY = 'T23:59:59.000Z';

export function draftOf(due: DueDate): DueDraft {
  switch (due.kind) {
    case 'fixed':
      return { ...NO_DUE, on: true, date: new Date(due.at).toISOString().slice(0, DATE_LENGTH) };
    case 'relative':
      return { ...NO_DUE, on: true, kind: 'relative', days: String(due.days) };
    default:
      return NO_DUE;
  }
}

/** The due date of an answer that gives only an instant, or none. */
export const dueAtOf = (at: string | null): DueDate =>
  at === null ? { kind: 'none' } : { kind: 'fixed', at };

export const sameDue = (one: DueDate, other: DueDate): boolean =>
  one.kind === 'fixed' && other.kind === 'fixed'
    ? Date.parse(one.at) === Date.parse(other.at)
    : JSON.stringify(one) === JSON.stringify(other);

/** The due date the fields hold, or null while they hold none that can be saved. */
export function dueOf({ on, kind, date, days }: DueDraft, now = new Date()): DueDate | null {
  if (!on) {
    return { kind: 'none' };
  }
  if (kind === 'relative') {
    const count = Number(days);
    const fits = WHOLE.test(days.trim()) && count >= 1 && count <= MAX_DUE_DAYS;
    return fits ? { kind, days: count } : null;
  }
  const at = `${date}${END_OF_DAY}`;
  return DATE.test(date) && Date.parse(at) > now.getTime() ? { kind, at } : null;
}
