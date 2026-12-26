import { describe, expect, it } from 'vitest';
import {
  feedbackFor,
  feedbackForLearner,
  HandInBody,
  PeerReviewTask,
  TrainerReviewBody,
} from '../peer-review.js';

const task = PeerReviewTask.parse({
  title: 'Pitch a first call',
  instructions: 'Write a short pitch.',
  dueAt: '2027-01-15T12:00:00Z',
  format: 'text',
  checklist: ['Clear opening', 'Specific next step'],
  reviewers: 2,
  hideReviewerNames: true,
});
const feedback = { answers: [true, false], comment: 'Suggest a time to meet.' };
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('peer review', () => {
  it.each([0, 4, 1.5])('rejects %s reviewers', (reviewers) => {
    expect(PeerReviewTask.safeParse({ ...task, reviewers }).success).toBe(false);
  });
  it('needs one to eight nonempty points', () => {
    for (const checklist of [[], [' '], Array<string>(9).fill('Clear opening')]) {
      expect(PeerReviewTask.safeParse({ ...task, checklist }).success).toBe(false);
    }
    expect(
      PeerReviewTask.safeParse({ ...task, checklist: Array<string>(8).fill('Point') }).success,
    ).toBe(true);
  });
  it.each([
    { format: 'text', text: 'Hi Mia' },
    { format: 'file', fileId: id },
    { format: 'link', url: 'https://example.test/work' },
  ])('accepts the three formats %o', (body) => {
    expect(HandInBody.safeParse(body).success).toBe(true);
  });
  it.each([
    { format: 'text', text: ' ' },
    { format: 'file', fileId: '../local' },
    { format: 'link', url: 'javascript:void(0)' },
    { format: 'text', text: 'A', authorId: id },
  ])('rejects invalid submissions %o', (body) => {
    expect(HandInBody.safeParse(body).success).toBe(false);
  });
  it('takes exactly one answer per point and no identity from a reviewer', () => {
    expect(feedbackFor(task).parse(feedback)).toEqual(feedback);
    expect(feedbackFor(task).safeParse({ ...feedback, answers: [true] }).success).toBe(false);
    expect(feedbackFor(task).safeParse({ ...feedback, reviewerId: id }).success).toBe(false);
  });
  it('keeps names and internal ids out of anonymous feedback, including outstanding reviews', () => {
    const stored = { ...feedback, reviewerId: id, reviewerName: 'Jo' };
    expect(feedbackForLearner(task, 'Jo', stored)).toEqual({ reviewerName: null, feedback });
    expect(feedbackForLearner(task, 'Jo', null)).toEqual({ reviewerName: null, feedback: null });
    expect(feedbackForLearner({ ...task, hideReviewerNames: false }, 'Jo', stored)).toEqual({
      reviewerName: 'Jo',
      feedback,
    });
  });
  it('requires feedback for revision and a replacement for reassignment', () => {
    expect(TrainerReviewBody.safeParse({ action: 'accept' }).success).toBe(true);
    expect(TrainerReviewBody.safeParse({ action: 'revise' }).success).toBe(false);
    expect(TrainerReviewBody.safeParse({ action: 'reassign', reviewId: id }).success).toBe(false);
  });
});
