import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { MarkResult } from '../_actions/mark';
import { failureText } from '../_copy/reasons';
import { readableDate } from '../_course/model';

export const MARK_COPY = {
  mark: 'Mark as complete',
  marking: 'Marking',
  cancel: 'Cancel',
  day: 'Completed on',
  dayWrong: 'Choose today or an earlier day.',
  reason: 'Reason',
  reasonHint: 'Admins and managers can read it. It stays in the audit log for good.',
  reasonExample: 'Attended the class on site',
  reasonWrong: 'Say why, in one line.',
  takeBack: 'Take back the mark',
  /** The names of two facts in the person's dialog. */
  markedBy: 'Marked by',
  why: 'Reason',
  /** Nobody to name: they have no name, or are no longer there. */
  nobody: 'Name not given',
} as const;

export const markTitle = (name: string): string => `Mark ${name} as complete?`;
export const marked = (name: string): string => `${name} is marked as complete.`;
export const takeBackTitle = (name: string): string => `Take back the mark of ${name}?`;
export const takeBackBody = (name: string): string =>
  `${name} is then as far as their lessons say.`;

export const takenBack = (name: string, completedAt: string | null): string =>
  completedAt === null
    ? `The mark of ${name} is taken back.`
    : `The mark is taken back. ${name} finished the course on ${readableDate(completedAt)}.`;

type NotDone = Exclude<MarkResult, { kind: 'done' }>;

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

export const takeBackFailed = (result: NotDone, name: string): string =>
  failed(result, `${name} has no mark any more. Reload the page.`);
