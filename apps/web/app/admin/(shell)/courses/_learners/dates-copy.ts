import type { DueDate } from '@open-lms/contracts';
import type { DatesResult } from '../_actions/dates';
import { readableDate } from '../_course/model';
import { DUE_COPY, dueFailed, dueMoved } from '../_due/due-copy';
import { dueAtOf, sameDue } from '../_due/model';

export const DATES_COPY = {
  ends: 'Access ends',
  ended: 'Access ended',
  endsHint: 'They can open lessons until the end of this day.',
  lastDay: 'Last day of access',
  change: 'Change due dates',
  changeDates: 'Change dates',
  changeEnd: 'Change when access ends',
  endWrong: DUE_COPY.dateWrong,
  beforeDue: 'Access cannot end before their due date.',
  afterEnd: 'This is after the day access ends. Move Access ends first.',
  dueElsewhere: 'Their due date comes from a group, team or learning path.',
} as const;

/** Of the people chosen, those this does not change. */
export const staysText = (count: number): string =>
  count === 1
    ? '1 due date comes from a group, team or learning path, and stays.'
    : `${count} due dates come from a group, team or learning path, and stay.`;

export const datesTitle = (name: string): string => `Dates for ${name}`;
export const accessTitle = (name: string): string => `Access for ${name}`;
export const datesSaved = (name: string): string => `The dates for ${name} are saved.`;

/** The two days of one person, as they are stored. */
export interface Days {
  due: DueDate;
  endsAt: string | null;
}

const NOT_SAVED = 'Your change is not saved. Press Save to use it instead.';

const dueNow = (due: DueDate): string =>
  due.kind === 'fixed' ? `the due date is ${readableDate(due.at)} now` : 'there is no due date now';

const endNow = (at: string | null): string =>
  at === null ? 'access has no end now' : `access ends ${readableDate(at)} now`;

/** Which of the two days somebody else changed, and what it is now. */
export function datesMoved(was: Days, now: Days): string {
  const isDue = !sameDue(was.due, now.due);
  const isEnd = !sameDue(dueAtOf(was.endsAt), dueAtOf(now.endsAt));
  if (isDue && isEnd) {
    const changed = 'The due date and the day access ends were changed after you opened this';
    return `${changed}: ${dueNow(now.due)} and ${endNow(now.endsAt)}. ${NOT_SAVED}`;
  }
  if (isEnd) {
    const changed = 'The day access ends was changed after you opened this';
    return `${changed}: ${endNow(now.endsAt)}. ${NOT_SAVED}`;
  }
  if (isDue) {
    return dueMoved(now.due);
  }
  // The list no longer has this person's days, so which one changed cannot be told.
  return 'These dates were changed after you opened this. Your change is not saved. Reload the page to see what they are now.';
}

/** "Access ends 14 Jan 2027", in UTC as due days are. */
export const endWords = (at: string, ended: boolean): string =>
  `${ended ? DATES_COPY.ended : DATES_COPY.ends} ${readableDate(at)}`;

const REFUSED = {
  after_end: DATES_COPY.afterEnd,
  before_due: DATES_COPY.beforeDue,
  end_past: DATES_COPY.endWrong,
} as const;

type Failed = Exclude<DatesResult, { kind: 'done' | 'moved' }>;
type OfDates = Extract<Failed, { kind: keyof typeof REFUSED }>;

const isOfDates = (result: Failed): result is OfDates => result.kind in REFUSED;

export const datesFailed = (result: Failed): string =>
  isOfDates(result) ? REFUSED[result.kind] : dueFailed(result);
