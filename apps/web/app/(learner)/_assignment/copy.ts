import type { HandIn, HandInWay, MyPeerReviews } from '@open-lms/contracts';

export const ASSIGNMENT_COPY = {
  way: 'Hand in',
  text: 'Your answer',
  textExample: 'Write your answer',
  link: 'Link to your work',
  linkExample: 'https://',
  linkHint: 'Check that your trainer can open it.',
  send: 'Hand in',
  sendAgain: 'Hand in again',
  sending: 'Handing in',
  loading: 'Loading your work',
  earlier: 'Earlier versions',
  comment: 'From your trainer',
  earlierRound: 'From before you renewed your certificate.',
} as const;

export const WAY_LABEL: Readonly<Record<HandInWay, string>> = { text: 'Text', link: 'Link' };

export type Trouble = 'no_text' | 'no_link' | 'changed' | 'failed' | 'unread';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  no_text: 'Write your answer first.',
  no_link: 'Give a full address, such as https://example.com/work.',
  changed: 'This assignment changed just now, so nothing was handed in.',
  failed: 'Not handed in. Your work is still here. Try again.',
  unread: 'Your work could not be loaded.',
};

/** What became of one version, in a word or two. */
export function stateText({ review }: Pick<HandIn, 'review'>): string {
  if (review === null) {
    return 'Waiting for review';
  }
  return review.decision === 'accept' ? 'Accepted' : 'Changes asked';
}

/** The same for work that other learners review, until a trainer answers. */
export function peerState(
  { review, number, earlierRound }: HandIn,
  peer: MyPeerReviews | undefined,
): string | undefined {
  if (!peer || review !== null || number > 1 || earlierRound) {
    return undefined;
  }
  return peer.got < peer.asked ? `${peer.got} of ${peer.asked} reviewed` : 'Reviewed';
}

export const versionText = (number: number): string => `Version ${number}`;
export const scoreText = (score: number): string => `Score: ${score} of 100`;
