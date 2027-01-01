import { describe, expect, it } from 'vitest';
import { AssignmentInput } from '../assignment-content.js';
import { PeerReviewInput, SendPeerReviewBody } from '../peer-review.js';

const questions = [
  { text: 'What is good?', answer: 'words' },
  { text: 'How clear is it?', answer: 'points' },
];

describe('an assignment that other learners review', () => {
  it('asks for two reviews unless the author says otherwise', () => {
    expect(PeerReviewInput.parse({ questions }).reviews).toBe(2);
  });

  it('is one a trainer reviews when nothing is said', () => {
    const task = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] };
    expect(AssignmentInput.parse(task)).not.toHaveProperty('peerReview');
  });

  it('takes no files, which could say whose work it is', () => {
    const task = { kind: 'assignment', instructions: 'Plan a talk.', accepts: ['text'] };
    const byPeers = { ...task, peerReview: { questions } };
    expect(AssignmentInput.safeParse({ ...byPeers, files: false }).success).toBe(true);
    expect(AssignmentInput.safeParse({ ...byPeers, files: true }).success).toBe(false);
  });

  it.each([
    ['no review', { reviews: 0, questions }],
    ['more than five reviews', { reviews: 6, questions }],
    ['one question', { questions: questions.slice(1) }],
    [
      'six questions',
      { questions: Array.from({ length: 6 }, (_, at) => ({ ...questions[0], text: `Q${at}` })) },
    ],
    [
      'the same question twice',
      { questions: [questions[0], { ...questions[1], text: 'WHAT IS GOOD?' }] },
    ],
    ['a question of two lines', { questions: [questions[0], { ...questions[1], text: 'a\nb' }] }],
  ])('is refused with %s', (_what, input) => {
    expect(PeerReviewInput.safeParse(input).success).toBe(false);
  });
});

describe('a review that is sent', () => {
  it('has words or points for each question', () => {
    const answers = [{ words: ' Clear. ' }, { points: 5 }];
    expect(SendPeerReviewBody.parse({ answers }).answers).toEqual([
      { words: 'Clear.' },
      { points: 5 },
    ]);
  });

  it.each([
    { words: ' ' },
    { words: 'a'.repeat(501) },
    { points: 0 },
    { points: 6 },
    { points: 2.5 },
  ])('is refused with %j', (answer) => {
    expect(SendPeerReviewBody.safeParse({ answers: [answer, { points: 1 }] }).success).toBe(false);
  });
});
