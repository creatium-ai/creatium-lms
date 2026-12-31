import { BULK_DUE_LIMITS, type BulkDueLeft, type OwnDueDate } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../_ui/state-copy';
import type { BulkRefusal } from '../_actions/bulk-due';
import { failureText } from '../_copy/reasons';
import { readableDate } from '../_course/model';
import { DUE_COPY } from '../_due/due-copy';

export const BULK_COPY = {
  change: 'Change due date',
  everyone: 'Choose everyone in this list',
  all: 'Everyone in this list',
  next: 'Next',
  checking: 'Checking',
  back: 'Back',
  nobody: 'Nobody’s due date would change.',
  leaves: 'These keep the date they have:',
  moved: 'Something changed after you looked, so nothing was saved. This is how it stands now.',
} as const;

const number = (count: number): string => count.toLocaleString('en-US');
const people = (count: number): string => `${number(count)} ${count === 1 ? 'person' : 'people'}`;

export const selected = (count: number): string => `${number(count)} selected`;

/** What pressing the button would do. */
export const changesText = (count: number, due: OwnDueDate): string =>
  due.kind === 'fixed'
    ? `${people(count)} will have ${readableDate(due.at)} as their due date.`
    : `${people(count)} will have no due date of their own.`;

export const applyLabel = (count: number, due: OwnDueDate): string =>
  `${due.kind === 'fixed' ? 'Change' : 'Remove'} ${number(count)} due ${count === 1 ? 'date' : 'dates'}`;

/** For one person, and for more. */
const REASONS: Readonly<Record<keyof BulkDueLeft, readonly [string, string]>> = {
  finished: ['completed the course', 'completed the course'],
  accessEnded: ['no longer has access', 'no longer have access'],
  dueElsewhere: [
    'gets the date from a group, team or learning path',
    'get their date from a group, team or learning path',
  ],
  accessEndsBefore: ['loses access before this date', 'lose access before this date'],
  alreadySo: ['has this already', 'have this already'],
  notEnrolled: ['is no longer enrolled', 'are no longer enrolled'],
};

export interface LeftLine {
  why: keyof BulkDueLeft;
  text: string;
}

/** Who keeps their date and why. Reasons that are true of nobody are left out. */
export const leftLines = (left: BulkDueLeft): LeftLine[] =>
  (Object.keys(REASONS) as LeftLine['why'][])
    .filter((why) => left[why] > 0)
    .map((why) => ({ why, text: `${number(left[why])} ${REASONS[why][left[why] === 1 ? 0 : 1]}` }));

/** `changed` is 0 when the same change had been saved before, as after an answer that was lost. */
export function savedText(changed: number, due: OwnDueDate): string {
  if (changed === 0) {
    return 'There was nothing left to change. Everyone who can have this date has it.';
  }
  return due.kind === 'fixed'
    ? `The due date of ${people(changed)} is ${readableDate(due.at)} now.`
    : `The due date of ${people(changed)} is removed.`;
}

export function refusedText(refusal: BulkRefusal): string {
  switch (refusal.kind) {
    case 'past':
      return DUE_COPY.dateWrong;
    case 'too_many':
      return `One change can move ${people(BULK_DUE_LIMITS.changes)} at most. Filter the list first.`;
    case 'gone':
      return 'This course, team or group is no longer there. Reload the page.';
    case 'unreachable':
      return UNSURE_MESSAGE;
    default:
      return failureText(refusal, 'Another change is being made right now. Try again.');
  }
}
