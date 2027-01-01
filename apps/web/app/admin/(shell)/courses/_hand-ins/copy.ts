import type { HandInRow, HandInState } from '@open-lms/contracts';
import type { LozengeTone } from '@open-lms/maker-ui';

export const HAND_IN_COPY = {
  title: 'Assignments',
  filter: 'Show',
  waiting: 'Waiting',
  reviewed: 'Reviewed',
  noneWaiting: 'Nothing waits for a review.',
  noneReviewed: 'Nothing was reviewed yet.',
  unread: 'The assignments could not be loaded.',
  retry: 'Try again',
  more: 'Show more',
  loading: 'Loading',
  files: 'Files',
  instructions: 'Instructions',
  comment: 'Comment',
  commentExample: 'What is good, and what to change',
  commentMissing: 'Say what to change.',
  score: 'Score, 0 to 100',
  scoreExample: 'Optional',
  scoreWrong: 'Use a whole number from 0 to 100.',
  accept: 'Accept',
  revise: 'Ask for changes',
  sending: 'Saving',
  close: 'Close',
  leaveTitle: 'Throw away your answer?',
  leaveBody: 'What you typed is not sent yet.',
  leave: 'Throw it away',
  stay: 'Keep it',
  earlierRound: 'from before the renewal',
  earlierRoundSaid:
    'From before this person began to renew their certificate. Your answer does not complete the lesson they have to do again.',
  gone: 'This work can no longer be opened.',
  changed: 'Someone else changed this hand-in, so nothing was saved. This is what it is now.',
  fromLearners: 'Reviews by other learners',
  noReviews: 'No learner has this to review yet.',
  notSent: 'Not sent yet',
  takenAway: 'Taken away',
  takeAway: 'Take away',
  give: 'Ask another learner',
  nobody: 'Nobody else who handed in can review this. You can decide yourself.',
  hiddenName: 'A learner',
  unpublished: 'Publish the course to review this.',
} as const;

export const STATE: Readonly<Record<HandInState, { label: string; tone: LozengeTone }>> = {
  waiting: { label: 'Waiting', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  revise: { label: 'Changes asked', tone: 'neutral' },
  reviewed: { label: 'Reviewed', tone: 'success' },
};

export const versionText = (number: number): string => `Version ${number}`;
export const scoreText = (score: number): string => `${score} of 100`;

/** Who handed it in: by name, or by address for someone without one. */
export const learnerName = ({ name, email }: HandInRow['learner']): string =>
  name ?? email ?? 'Name not given';

export const saidAccepted = (name: string): string => `The work of ${name} is accepted.`;
export const saidRevise = (name: string): string => `${name} can hand in again.`;

export const gotText = (got: number, asked: number): string =>
  `${got} of ${asked} ${asked === 1 ? 'review' : 'reviews'}`;
export const pointsText = (points: number): string => `${points} of 5`;
