import type { Failure } from '../_actions/outcome';
import type { EnrolOutcome } from './rounds';

export const ENROL_COPY = {
  open: 'Enroll people',
  search: 'Search people by name or email',
  intro: 'Choose as many people as you like. Your choices stay while you search.',
  same: 'People who are already enrolled keep their place and their progress.',
  sameDue: 'People who are already enrolled keep their progress and get this due date too.',
  people: 'People to choose from',
  deactivated: 'Deactivated, so cannot be enrolled',
  none: 'Nobody matches. Try another name or email.',
  loading: 'Finding people',
  more: 'Show more people',
  moreFailed: 'We could not load more people. Your choices are kept.',
  chooseShown: 'Choose everyone shown',
  clear: 'Clear choices',
  close: 'Done',
  cancel: 'Cancel',
  retry: 'Try again',
  resultTitle: 'Not enrolled',
  reviewTitle: 'Enrollment results',
} as const;

export const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`);

export const enrolTitle = (course: string): string => `Enroll people in ${course}`;
export const chosenText = (count: number): string =>
  count === 0 ? 'Nobody chosen yet' : `${people(count)} chosen`;
export const enrolLabel = (count: number): string =>
  count === 0 ? 'Enroll' : `Enroll ${people(count)}`;
export const runningText = (done: number, total: number): string =>
  `Enrolling: ${done} of ${total} done. Keep this window open.`;
export function doneText(enrolled: number, total: number, uncertain = 0): string {
  const refused = total - enrolled - uncertain;
  if (uncertain > 0) {
    if (uncertain === total) {
      return 'Enrollment not confirmed.';
    }
    return `${enrolled} enrolled. ${uncertain} not confirmed.${refused > 0 ? ` ${refused} not enrolled.` : ''}`;
  }
  return enrolled === total
    ? `${people(total)} enrolled.`
    : `${enrolled} of ${people(total)} enrolled. ${refused} not enrolled.`;
}

/** Why people could not be listed. Nothing was being saved, so it does not talk about saving. */
export function searchFailed(failure: Failure): string {
  switch (failure.kind) {
    case 'signed_out':
      return 'Your session has ended. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see people. Your roles may have changed.';
    case 'unreachable':
      return 'The LMS could not be reached, so nobody is shown. Your choices are kept.';
    default:
      return 'People could not be shown. Your choices are kept.';
  }
}

const OUTCOME_TEXT: Readonly<Record<EnrolOutcome, string>> = {
  enrolled: 'enrolled.',
  deactivated: 'their account may be deactivated, or another change was being made. Try again.',
  ends_before: 'their access ends before that due date. Change when it ends first.',
  gone: 'the person or the course no longer exists.',
  forbidden: 'you can no longer enroll people. Your roles may have changed.',
  signed_out: 'your session has ended. Reload the page to sign in again.',
  not_enrolled: 'not enrolled because the LMS was updated.',
  enrolment_unconfirmed:
    'the enrollment may have been saved. Check the learners list for this course before trying again.',
  due_unconfirmed:
    'the enrollment and due date may have been saved. Check the learners list for this course before making changes.',
  unreachable: 'the LMS could not be reached, so this may not have been saved.',
  failed: 'something went wrong on our side.',
};

export const outcomeText = (outcome: EnrolOutcome): string => OUTCOME_TEXT[outcome];
