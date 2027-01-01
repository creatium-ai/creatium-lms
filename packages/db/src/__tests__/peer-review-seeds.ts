import { enrolments, type PeerAnswerJson, type PeerReviewJson, peerReviews } from '../schema.js';
import { ASSIGNMENT_ITEM, seedHandIn } from './module-seeds.js';
import { seedPerson, type TestDb } from './test-db.js';

const PEER_REVIEW: PeerReviewJson = {
  reviews: 2,
  questions: [
    { text: 'What is good?', answer: 'words' },
    { text: 'How clear is it?', answer: 'points' },
  ],
};

/** An assignment that other learners review. */
export const peerItem = (reviews = 2) => ({
  ...ASSIGNMENT_ITEM,
  peerReview: { ...PEER_REVIEW, reviews },
});

export const SAID: PeerAnswerJson[] = [
  { question: 'What is good?', words: 'The start.' },
  { question: 'How clear is it?', points: 4 },
];

interface ToReview {
  organisationId: string;
  courseId: string;
  itemId: string;
  reviewerAttemptId: string;
}

/** The work of one more person in the course, with the review that this attempt sent of it. */
export async function seedPeerReview(
  db: TestDb,
  { organisationId, courseId, itemId, reviewerAttemptId }: ToReview,
): Promise<{ reviewId: string; handInId: string; authorId: string }> {
  const authorId = await seedPerson(db, organisationId, { status: 'active' });
  const [{ id: enrolmentId }] = await db
    .insert(enrolments)
    .values({ organisationId, userId: authorId, courseId })
    .returning();
  const { handInId } = await seedHandIn(db, { organisationId, enrolmentId, itemId });
  const [{ id: reviewId }] = await db
    .insert(peerReviews)
    .values({ organisationId, handInId, reviewerAttemptId, answers: SAID, sentAt: new Date() })
    .returning();
  return { reviewId, handInId, authorId };
}
