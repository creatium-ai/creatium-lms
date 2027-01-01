import type { MyPeerReviews } from '@open-lms/contracts';

export const PEER_COPY = {
  hint: 'Other learners review this without your name. Leave your name out of it.',
  take: 'Review a work',
  takeMore: 'Review one more',
  taking: 'Loading',
  send: 'Send review',
  sending: 'Sending',
  words: 'A few words',
  pointsHint: '1 is low, 5 is high.',
  fromLearners: 'From another learner',
} as const;

export type PeerTrouble = 'changed' | 'failed' | 'not_taken';

export const PEER_TROUBLE: Readonly<Record<PeerTrouble, string>> = {
  changed: 'This changed just now, so your review was not sent. This is what comes next.',
  failed: 'Not sent. Your review is still here. Try again.',
  not_taken: 'No work could be loaded. Try again.',
};

export const ANSWER_MISSING = { words: 'Write a few words.', points: 'Choose 1 to 5.' } as const;

const reviews = (count: number): string => (count === 1 ? '1 review' : `${count} reviews`);

/** The heading over the work of somebody else. */
export const reviewTitle = ({ given, asked }: MyPeerReviews): string =>
  given < asked ? `Review ${given + 1} of ${asked}` : 'One more review';

/** The one line that says what comes next. None where the rest of the page says it. */
export function nextText({ next, given, got, asked }: MyPeerReviews): string | null {
  switch (next) {
    case 'take':
      return `Next: review the work of other learners. ${given} of ${asked} done.`;
    case 'no_work':
      return `Nothing to review yet. Come back when more people have handed in. You gave ${given} of ${reviews(asked)}. Your trainer can also finish this lesson for you.`;
    case 'reviews':
      return `Your part is done. Your work has ${got} of ${reviews(asked)}. Your trainer can also finish this lesson for you.`;
    default:
      return null;
  }
}

export const pointsText = (points: number): string => `${points} of 5`;
