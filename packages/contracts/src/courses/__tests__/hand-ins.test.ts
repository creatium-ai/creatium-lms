import { describe, expect, it } from 'vitest';
import { HandInWorkBody, ReviewHandInBody } from '../hand-ins.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('work that is handed in', () => {
  it.each([
    { format: 'text', text: 'My plan' },
    { format: 'link', url: 'https://example.test/plan' },
  ])('is text or a link: %o', (work) => {
    expect(HandInWorkBody.parse({ id, work }).work).toEqual(work);
  });

  it.each([
    { format: 'text', text: '  ' },
    { format: 'text', text: '\u200b\u2060' },
    { format: 'link', url: 'javascript:alert(1)' },
    { format: 'link', url: 'https://name:word@example.test' },
    { format: 'file', fileId: id },
  ])('is refused as %o', (work) => {
    expect(HandInWorkBody.safeParse({ id, work }).success).toBe(false);
  });

  it('needs the id that makes a retry safe', () => {
    const work = { format: 'text', text: 'My plan' };
    expect(HandInWorkBody.safeParse({ work }).success).toBe(false);
  });
});

describe('a review', () => {
  it('is accepted with no more than the decision', () => {
    expect(ReviewHandInBody.parse({ decision: 'accept' })).toEqual({
      decision: 'accept',
      comment: null,
      score: null,
    });
  });

  it('says what to change', () => {
    expect(ReviewHandInBody.safeParse({ decision: 'revise' }).success).toBe(false);
    const said = { decision: 'revise', comment: 'Add an ending.' };
    expect(ReviewHandInBody.safeParse(said).success).toBe(true);
  });

  it('takes no comment that nobody can see', () => {
    for (const decision of ['accept', 'revise']) {
      const said = { decision, comment: '\u200b' };
      expect(ReviewHandInBody.safeParse(said).success).toBe(false);
    }
  });

  it.each([-1, 101, 50.5])('refuses a score of %s', (score) => {
    expect(ReviewHandInBody.safeParse({ decision: 'accept', score }).success).toBe(false);
  });
});
