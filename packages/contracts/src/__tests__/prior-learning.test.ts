import { describe, expect, it } from 'vitest';
import { NewPriorLearning, PriorLearningReview } from '../prior-learning.js';

const sent = {
  title: 'First aid',
  issuer: 'Northwind Training',
  issuedOn: '2026-03-01',
  link: 'https://example.org/c/1',
};
const DAY_MS = 24 * 60 * 60 * 1000;

describe('a certificate from elsewhere', () => {
  it('needs no end and no link', () => {
    expect(NewPriorLearning.parse({ ...sent, link: undefined })).toEqual({
      ...sent,
      link: null,
      expiresOn: null,
    });
  });

  it.each([
    ['a link that is not https', { link: 'http://example.org/c/1' }],
    ['a link that runs', { link: 'javascript:alert(1)' }],
    ['a day to come', { issuedOn: new Date(Date.now() + 3 * DAY_MS).toISOString().slice(0, 10) }],
    ['an end before its start', { expiresOn: '2026-02-28' }],
    ['a title nobody can see', { title: '\u200b' }],
    ['a state of its own', { state: 'accepted' }],
  ])('is refused with %s', (_, changes) => {
    expect(NewPriorLearning.safeParse({ ...sent, ...changes }).success).toBe(false);
  });
});

it('is declined only with a reason', () => {
  const is = (review: object) => PriorLearningReview.safeParse({ revision: 1, ...review }).success;
  expect(is({ decision: 'accept' })).toBe(true);
  expect(is({ decision: 'decline' })).toBe(false);
  expect(is({ decision: 'decline', reason: ' ' })).toBe(false);
  expect(is({ decision: 'decline', reason: 'The name is not yours' })).toBe(true);
});
