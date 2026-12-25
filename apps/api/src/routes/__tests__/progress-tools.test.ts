import { type LearnerProgress, type ReportedScore } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { courseLearnersTool, personProgressTool } from '../progress-tools.js';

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
