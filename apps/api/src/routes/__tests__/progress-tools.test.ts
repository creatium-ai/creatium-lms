import { type LearnerProgress, type ReportedScore } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import {
  courseLearnersTool,
  personProgressTool,
  progressSummaryTool,
  teamProgressTool,
} from '../progress-tools.js';

const ID = '11111111-1111-4111-8111-111111111111';
const score: ReportedScore = {
  item: { id: ID, title: 'The quiz' },
  scaled: 0.8,
  raw: 8,
  verdict: 'passed',
  final: true,
};
const learner = {
  userId: ID,
  displayName: 'Ada',
  email: null,
  attempt: null,
  byHand: true,
  scores: [score, { ...score, item: null }],
} as LearnerProgress;
const course = { id: ID, title: 'Fire safety', published: true, coverPhoto: ID };

describe('the scores an assistant gets', () => {
  it.each([
    ['of a course', courseLearnersTool],
    ['of a person', personProgressTool],
  ])('name the lesson they belong to, without its id (%s)', (_of, { select }) => {
    const body = { items: [{ ...learner, course }], nextCursor: null };
    const { items } = select?.(body) as { items: { scores: unknown }[] };
    const { item: _item, ...said } = score;
    expect(items[0].scores).toEqual([
      { ...said, lesson: 'The quiz' },
      { ...said, lesson: null },
    ]);
  });
});

describe('a field the page gets later', () => {
  const step = { id: ID, name: 'Sales' };
  const counts = { enrolled: 2, completed: 1 };
  const summary = {
    asOf: '2026-01-31T00:00:00.000Z',
    period: { days: 30, from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T00:00:00.000Z' },
    covers: { units: 'all' },
    unit: step,
    figures: {
      ...counts,
      activeLearners: { last7Days: 1, last30Days: 2 },
      completion: { completed: 1, enrolments: 2, rate: 0.5 },
    },
    previous: counts,
    daily: [{ ...counts, to: '2026-01-31T00:00:00.000Z' }],
  };
  const team = { ...step, path: [step], enrolments: 2, completed: 1 };

  it('stays out of the summary an assistant gets', () => {
    expect(progressSummaryTool.select?.({ ...summary, later: 'x' })).toEqual(summary);
  });

  it('stays out of the teams an assistant gets', () => {
    const body = { items: [{ ...team, later: 'x' }], nextCursor: null };
    expect(teamProgressTool.select?.(body)).toEqual({ items: [team], nextCursor: null });
  });
});
