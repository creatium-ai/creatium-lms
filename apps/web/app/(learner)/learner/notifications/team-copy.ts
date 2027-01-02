import type { TeamRequest, TeamRequestAnswered } from '@open-lms/contracts';
import type { ClientFailure } from '../../_client/learner-api';

export const TEAM_COPY = {
  title: 'Requests from your team',
  approve: 'Approve',
  decline: 'Decline',
  cancel: 'Cancel',
  reason: 'Reason',
  reasonHint: 'They see it in their notification.',
  reasonExample: 'Optional',
} as const;

/** Somebody without a name goes by their email. */
export const nameOf = ({ name, email }: TeamRequest): string => name ?? email;

export const moreText = (shown: number, total: number): string =>
  `The first ${shown} of ${total}. The others follow as you answer these.`;

const DONE: Readonly<Record<TeamRequestAnswered['status'], (name: string) => string>> = {
  enrolled: (name) => `${name} is enrolled.`,
  waitlisted: (name) => `The course is full, so ${name} is on the waitlist.`,
  declined: (name) => `The request of ${name} was declined.`,
};
export const doneText = (status: TeamRequestAnswered['status'], request: TeamRequest): string =>
  DONE[status](nameOf(request));

/** Somebody else answered it, it was taken back, or the person reports to somebody else now. */
export const isGone = ({ code }: ClientFailure): boolean => code === 'not_found';
export const GONE = 'This request does not wait for you any more.';

export const whyNotAnswered = ({ code }: ClientFailure): string =>
  code === 'unauthenticated'
    ? 'You are signed out. Sign in again to answer.'
    : 'We could not confirm your answer. Try again.';
