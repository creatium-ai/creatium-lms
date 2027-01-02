import type { RequestsAnswered } from '@open-lms/contracts';

export type ListKind = 'requests' | 'waitlist';

export const JOIN_COPY = {
  card: 'How people join',
  who: 'People can join',
  self: 'By themselves',
  ask: 'Ask first',
  askAbout: 'Someone who can enroll people says yes or no.',
  places: 'Places',
  noLimit: 'No limit',
  placesWrong: 'Enter a whole number from 1 to 100,000, or leave it empty.',
  save: 'Save changes',
  cancel: 'Cancel',
  saving: 'Saving…',
  saved: 'Saved.',
  conflict: 'Someone else changed these settings. Reload the page to see their changes.',
  failed: 'We couldn’t confirm the change. Try saving again.',
  full: 'This course is full. Who you enroll gets it all the same.',
} as const;

export const REQUESTS_COPY = {
  problem: 'We could not load the requests for this course.',
  requests: 'Requests',
  waitlist: 'Waitlist',
  full: 'This course is full. Who you approve goes on the waitlist.',
  all: 'Select all',
  approve: 'Approve',
  enroll: 'Enroll now',
  decline: 'Decline',
  remove: 'Remove',
  reason: 'Reason',
  reasonHint: 'They see it in their notification.',
  reasonExample: 'Optional',
  cancel: 'Cancel',
  failed: 'We couldn’t confirm this. Check the list and try again.',
} as const;

export const ASKED_COPY = { title: 'People ask to join' } as const;
export const requestsText = (count: number): string =>
  count === 1 ? '1 request' : `${count} requests`;
export const moreCourses = (count: number): string =>
  `And ${count} more ${count === 1 ? 'course. It shows' : 'courses. They show'} here as you answer these.`;

const people = (count: number): string => (count === 1 ? '1 person' : `${count} people`);

/** `taken` can be more than `places`: an admin may enroll more on purpose. */
export const takenText = (taken: number, places: number): string => `${taken} of ${places} taken`;

export const moreText = (shown: number, total: number): string =>
  `The first ${shown} of ${total}. The others follow as you answer these.`;

export const declineTitle = (kind: ListKind, count: number): string =>
  kind === 'requests' ? `Decline ${people(count)}?` : `Remove ${people(count)} from the waitlist?`;

/** What was done, with a word for those that somebody else was faster with. */
export function answeredText(answered: RequestsAnswered, kind: ListKind): string {
  const { enrolled, waitlisted, declined, gone } = answered;
  const parts = [
    [enrolled, 'enrolled'],
    [waitlisted, 'put on the waitlist'],
    [declined, kind === 'requests' ? 'declined' : 'removed from the waitlist'],
    [gone, 'not waiting any more'],
  ] as const;
  return parts
    .filter(([count]) => count > 0)
    .map(([count, what]) => `${people(count)} ${what}.`)
    .join(' ');
}
