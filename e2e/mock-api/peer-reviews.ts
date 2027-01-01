// The reviews that learners give each other in the mock API, as in the real one
// (apps/api/src/routes/my-peer-reviews.ts). There is always the work of one other person to give.
import {
  SendPeerReviewBody,
  type HandIn,
  type MyPeerReviews,
  type PeerReviewContent,
} from '@open-lms/contracts';

const WORK: MyPeerReviews['toReview'] = {
  id: '6e6e6e6e-0000-4000-8000-000000000021',
  work: { format: 'text', text: 'Dear colleague, thank you for your help.' },
};

// By attempt.
const held = new Map<string, { given: number; hasWork: boolean }>();
const of = (attemptId: string) => held.get(attemptId) ?? { given: 0, hasWork: false };

export function peerStanding(
  attemptId: string,
  { reviews: asked }: PeerReviewContent,
  [newest]: readonly HandIn[],
): MyPeerReviews {
  const { given, hasWork } = of(attemptId);
  const got = newest?.reviews?.length ?? 0;
  const base = { asked, given, got, canGiveMore: false, toReview: hasWork ? WORK : null };
  if (!newest) {
    return { ...base, next: 'hand_in' };
  }
  if (hasWork) {
    return { ...base, next: 'review' };
  }
  if (newest.review) {
    return { ...base, next: newest.review.decision === 'accept' ? 'done' : 'trainer' };
  }
  if (given < asked) {
    return { ...base, next: 'take' };
  }
  return { ...base, next: got < asked ? 'reviews' : 'done' };
}

/** Gives work to review, or takes the review that was sent. False for one that is not right. */
export function changePeers(attemptId: string, isSent: boolean, body: unknown): boolean {
  const { given } = of(attemptId);
  if (isSent && !SendPeerReviewBody.safeParse(body).success) {
    return false;
  }
  held.set(attemptId, isSent ? { given: given + 1, hasWork: false } : { given, hasWork: true });
  return true;
}
