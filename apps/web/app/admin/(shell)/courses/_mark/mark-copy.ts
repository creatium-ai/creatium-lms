import type { CompletionMark } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { MarkResult } from '../_actions/mark';
import { failureText } from '../_copy/reasons';
import { readableDate } from '../_course/model';
import { dayOf } from './model';

export const MARK_COPY = {
  mark: 'Mark as complete',
  marking: 'Marking',
  cancel: 'Cancel',
  day: 'Completed on',
  dayWrong: 'Choose a date from January 1, 2000 through today.',
  reason: 'Reason',
  reasonHint: 'Admins and managers can read it. It stays in the audit log for good.',
  reasonExample: 'Attended the class on site',
  reasonWrong: 'Say why, in one line.',
  undo: 'Undo completion',
  // The page doesn't know whether a course comes after this one, so this is true without one too.
  undoBody:
    'Their progress goes back to what they did in the lessons. If completing it gave them another course, that one goes too, unless they finished it or something else gives it. If this course is assigned to them no more, it goes as well. What they did is kept.',
  /** The names of two facts in the person's dialog. */
  markedBy: 'Marked by',
  why: 'Reason',
  /** Nobody to name: they have no name, or are no longer there. */
  nobody: 'Name not given',
} as const;

export const markTitle = (name: string): string => `Mark ${name} as complete?`;
export const marked = (name: string): string => `${name} is marked as complete.`;
export const undoTitle = (name: string): string => `Undo the completion of ${name}?`;

export const undone = (name: string, completedAt: string | null): string =>
  completedAt === null
    ? `The completion of ${name} is undone.`
    : `The completion by hand is undone. ${name} finished the course on ${readableDate(dayOf(new Date(completedAt)))}.`;

/** `now`: how it is marked by then. Null when that was undone, undefined when it is not known. */
export function markMoved(name: string, now: CompletionMark | null | undefined): string {
  if (now === undefined) {
    return 'This was changed after you opened it. Your change is not saved. Reload the page to see what it is now.';
  }
  if (now === null) {
    return `The completion of ${name} was undone after you opened this. Your change is not saved. Press ${MARK_COPY.mark} to save it.`;
  }
  const { byName, day, reason } = now;
  const marking = `${byName ?? 'Somebody'} marked ${name} as complete after you opened this`;
  return `${marking}, for ${readableDate(day)}: “${reason}”. Your change is not saved. Press ${MARK_COPY.mark} to use yours instead.`;
}

type NotDone = Exclude<MarkResult, { kind: 'done' | 'moved' }>;

const failed = (result: NotDone, conflict: string): string => {
  switch (result.kind) {
    case 'to_come':
      return MARK_COPY.dayWrong;
    case 'gone':
      return 'They no longer have this course. Reload the page.';
    case 'unreachable':
      return UNSURE_MESSAGE;
    default:
      return failureText(result, conflict);
  }
};

export const markFailed = (result: NotDone, name: string): string =>
  failed(result, `${name} has completed the course by themselves. Nothing was changed.`);

export const undoFailed = (result: Exclude<MarkResult, { kind: 'done' }>, name: string): string =>
  result.kind === 'moved'
    ? `The completion of ${name} was changed after you opened this. Nothing was undone. Look at it again.`
    : failed(result, `${name} has no completion by hand any more. Reload the page.`);
