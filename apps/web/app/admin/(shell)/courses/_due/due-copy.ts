import { MAX_DUE_DAYS, type DueDate } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { DueResult } from '../_actions/due';
import { failureText } from '../_copy/reasons';
import { readableDate } from '../_course/model';

export const DUE_COPY = {
  set: 'Set a due date',
  how: 'How the due date is set',
  fixed: 'On a date',
  relative: 'After some days',
  date: 'Due date',
  dateWrong: 'Choose a date from today on. A day ends at midnight UTC.',
  days: 'Days after each person gets it',
  daysWrong: `Use a whole number from 1 to ${MAX_DUE_DAYS}.`,
  change: 'Change due date',
  save: 'Save',
  saving: 'Saving',
  cancel: 'Cancel',
  overdue: 'Overdue',
} as const;

export const dueTitle = (name: string): string => `Due date for ${name}`;
export const dueChanged = (name: string): string => `The due date for ${name} is saved.`;

// In UTC on purpose, unlike other dates: a due day ends at midnight UTC, so everyone reads the day
// that was chosen. See docs/course-due-dates.md.
export const dueOn = (at: string): string => `Due ${readableDate(at)}`;
export const earlierDue = (at: string): string =>
  `A group or team makes this due on ${readableDate(at)}. The earliest date counts.`;

/** The due date of a group or team, as its row says it. Null without one. */
export function dueText(due: DueDate): string | null {
  switch (due.kind) {
    case 'fixed':
      return dueOn(due.at);
    case 'relative':
      return `Due ${due.days === 1 ? '1 day' : `${due.days} days`} after each person gets it`;
    default:
      return null;
  }
}

/** `now`: what it was changed to. Null when that is not known. */
export function dueMoved(now: DueDate | null): string {
  const changed = 'This due date was changed after you opened it';
  if (now === null) {
    return `${changed}. Your change is not saved. Reload the page to see what it is now.`;
  }
  const is = now.kind === 'fixed' ? `it is ${readableDate(now.at)} now` : 'there is none now';
  return `${changed}: ${is}. Your change is not saved. Press Save to use it instead.`;
}

const CONFLICT = 'Something else was changed at that moment. Reload the page, then try again.';

export function dueFailed(result: Exclude<DueResult, { kind: 'done' | 'moved' }>): string {
  switch (result.kind) {
    case 'past':
      return DUE_COPY.dateWrong;
    case 'gone':
      return 'They no longer have this course. Reload the page.';
    case 'unreachable':
      return UNSURE_MESSAGE;
    default:
      return failureText(result, CONFLICT);
  }
}
