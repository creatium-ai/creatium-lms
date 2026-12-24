import { MAX_DUE_DAYS, type DueDate } from '@open-lms/contracts';
import type { DueResult } from '../_actions/due';
import { failureText } from '../_copy/reasons';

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
const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dueDay = (at: string): string => DATE.format(new Date(at));

export const dueOn = (at: string): string => `Due ${dueDay(at)}`;
export const earlierDue = (at: string): string =>
  `A group or team makes this due on ${dueDay(at)}. The earliest date counts.`;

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

const CONFLICT = 'Something else was changed at that moment. Reload the page, then try again.';

export function dueFailed(result: Exclude<DueResult, { kind: 'done' }>): string {
  switch (result.kind) {
    case 'past':
      return DUE_COPY.dateWrong;
    case 'gone':
      return 'They no longer have this course. Reload the page.';
    case 'unreachable':
      return 'No answer came, so this may or may not be saved. It is safe to try again.';
    default:
      return failureText(result, CONFLICT);
  }
}
