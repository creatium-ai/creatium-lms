import type { MySessionDate } from '@open-lms/contracts';

export const SESSION_COPY = {
  yours: 'Your date',
  yourDates: 'Your dates',
  others: 'Other dates',
  dates: 'Dates',
  none: 'No dates yet. Look again later.',
  signUp: 'Sign up',
  change: 'Change to this date',
  wait: 'Join the waitlist',
  cancel: 'Cancel my place',
  leave: 'Leave the waitlist',
  cancelTitle: 'Cancel your place?',
  cancelText: 'Someone else can take it. You can sign up again while there are places.',
  leaveTitle: 'Leave the waitlist?',
  leaveText: 'You lose your place in the line.',
  keeps: 'You keep your place on the other date until this one is yours.',
  ends: 'Signing up for another date takes you off this waitlist.',
  keep: 'Keep it',
  join: 'Join online',
  calendar: 'Add to calendar',
  online: 'Online',
  saving: 'Saving',
  loading: 'Loading the dates',
  again: 'Try again',
} as const;

export type Trouble = 'changed' | 'failed' | 'unread';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  changed: 'The dates changed just now, so nothing was saved. This is how they are now.',
  failed: 'Not saved. Try again.',
  unread: 'The dates could not be loaded.',
};

const MARK = {
  present: 'You were there',
  absent: 'You missed this one',
  excused: 'You were excused',
} as const;

/** What the learner's own date is to them, in a few words. */
export function stateText({ canceled, mine }: Pick<MySessionDate, 'canceled' | 'mine'>): string {
  if (canceled) {
    return 'Canceled. Choose another date.';
  }
  if (mine?.mark) {
    return MARK[mine.mark];
  }
  return mine?.state === 'waiting' ? 'You are on the waitlist' : 'You are signed up';
}

/** How much room a date has. Nothing for one without a limit. */
export function roomText(placesLeft: number | null): string | null {
  if (placesLeft === null) {
    return null;
  }
  if (placesLeft === 0) {
    return 'Full';
  }
  return placesLeft === 1 ? '1 place left' : `${placesLeft} places left`;
}

export const leaderText = (leader: string): string => `With ${leader}`;
