import { describe, expect, it } from 'vitest';
import { HAND_IN_COPY as C } from '../copy';
import { checkReview } from '../review-draft';

describe('an answer as a trainer types it', () => {
  it('needs no words and no score to accept', () => {
    expect(checkReview({ comment: '  ', score: '' }, 'accept')).toEqual({
      ok: true,
      body: { decision: 'accept', comment: null, score: null },
    });
  });

  it.each([' ', '\u200b'])('needs words that can be seen to ask for changes: %j', (comment) => {
    expect(checkReview({ comment, score: '' }, 'revise')).toEqual({
      ok: false,
      errors: { comment: C.commentMissing },
    });
  });

  it.each(['101', '-1', '7.5', 'ten'])('takes no score of %s', (score) => {
    expect(checkReview({ comment: '', score }, 'accept')).toEqual({
      ok: false,
      errors: { score: C.scoreWrong },
    });
  });

  it.each(['0', '100'])('takes a score of %s', (score) => {
    expect(checkReview({ comment: 'Good', score }, 'accept')).toMatchObject({
      body: { comment: 'Good', score: Number(score) },
    });
  });
});
