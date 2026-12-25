import { expect, it } from 'vitest';
import { MyLearningSummary, SUMMARY_MONTHS } from '../my-summary.js';

it('reads the summary of an API that does not say yet what is due soon or open again', () => {
  const older = {
    asOf: '2026-12-25T09:00:00.000Z',
    courses: { total: 1, notStarted: 1, inProgress: 0, completed: 0 },
    timeSpentSeconds: 0,
    months: Array.from({ length: SUMMARY_MONTHS }, () => ({ month: '2026-12', completed: 0 })),
    recent: [],
  };
  expect(MyLearningSummary.parse(older).dueSoon).toBe(0);
  expect(MyLearningSummary.parse({ ...older, dueSoon: 2 }).dueSoon).toBe(2);
  expect(MyLearningSummary.parse(older).reopened).toBe(0);
  expect(MyLearningSummary.parse({ ...older, reopened: 1 }).reopened).toBe(1);
});
