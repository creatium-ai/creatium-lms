import { ENROL_COPY, outcomeText as enrolOutcomeText } from '../../courses/_enrol/enrol-copy';
import type { EnrolOutcome } from '../../courses/_enrol/rounds';

export const CHOOSE_COPY = {
  region: 'Chosen people',
  enrol: 'Enroll in a course',
  group: 'Add to a group',
  clear: 'Clear',
  cancel: 'Cancel',
  done: 'Done',
  retry: ENROL_COPY.retry,
  failures: 'Not done',
  results: ENROL_COPY.reviewTitle,
  membershipResults: 'Membership results',
  enrolSend: 'Enroll',
  groupSend: 'Add to group',
  groupField: 'Group',
  chooseGroup: 'Choose a group',
  searchGroups: 'Search groups by name',
  groupHint: 'Groups made by hand. A synced group gets its people from where it is synced.',
  groupsFailed: 'Groups could not be loaded.',
  groupNotSent: 'the change was not sent.',
} as const;

export const outcomeText = (outcome: EnrolOutcome): string => enrolOutcomeText(outcome);

const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`);

export const enrolTitle = (count: number): string => `Enroll ${people(count)} in a course`;
export const groupTitle = (count: number): string => `Add ${people(count)} to a group`;
export const sendingText = (verb: string, done: number, total: number): string =>
  `${verb}: ${done} of ${total} done. Keep this window open.`;

/** Why people were not added, by the reason the action or the API gives. */
export const ADD_PROBLEM: Readonly<Record<string, string>> = {
  not_found: 'the person no longer exists.',
  deactivated: 'their account is deactivated.',
  not_allowed: 'you can no longer change groups. Your roles may have changed.',
  signed_out: 'your session has ended. Reload the page to sign in again.',
  gone: 'the group no longer exists.',
  synced: 'the group is synced now, so it cannot be changed here.',
  failed: 'something went wrong on our side.',
};
