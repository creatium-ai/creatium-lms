import { expect, it } from 'vitest';
import { AtRiskLearner, AtRiskQuery } from '../at-risk.js';

const ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const learner = {
  enrolmentId: ID,
  userId: ID,
  displayName: 'Ada',
  email: null,
  course: { id: ID, title: 'Fire safety' },
  dueAt: '2027-01-15T00:00:00.000Z',
};

it('never names anyone without a reason', () => {
  const reasons = [{ kind: 'inactive', days: 20 }];
  expect(AtRiskLearner.safeParse({ ...learner, reasons }).success).toBe(true);
  expect(AtRiskLearner.safeParse({ ...learner, reasons: [] }).success).toBe(false);
});

it('takes one team and a page', () => {
  expect(AtRiskQuery.parse({ unit: ID })).toEqual({ unit: ID, limit: 25 });
  expect(AtRiskQuery.safeParse({ unit: 'Sales' }).success).toBe(false);
});
