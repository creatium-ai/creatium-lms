import { describe, expect, it } from 'vitest';
import {
  ENROLLED,
  enrolledAnswers,
  groupAnswers,
  merged,
  retryIds,
  summaryOf,
  type Answer,
} from '../results';

const many = (count: number, kind: Answer['kind']): Answer[] =>
  Array.from({ length: count }, (_, at) => ({ id: `${kind}${at}`, kind }));

describe('what became of each person', () => {
  it.each([
    [
      [...many(12, 'done'), ...many(1, 'already'), ...many(2, 'failed')],
      '12 enrolled, 1 was already in, 2 could not be enrolled.',
    ],
    [many(3, 'done'), '3 enrolled.'],
    [many(2, 'already'), '2 were already in.'],
    [many(1, 'failed'), '1 could not be enrolled.'],
  ])('is counted in one line', (answers, text) => {
    expect(summaryOf(answers, ENROLLED)).toBe(text);
  });

  it('reads an enrolment, also from a server that does not say who was already in', () => {
    const answers = enrolledAnswers([
      { userId: 'a', outcome: 'enrolled' },
      { userId: 'b', outcome: 'enrolled', already: true },
      { userId: 'c', outcome: 'unreachable' },
      { userId: 'd', outcome: 'gone' },
    ]);
    expect(answers.map(({ kind, again }) => [kind, again ?? false])).toEqual([
      ['done', false],
      ['already', false],
      ['failed', true],
      ['failed', false],
    ]);
  });

  it('reads an answer of a group, and a call that was refused', () => {
    const answers = groupAnswers(['a', 'b', 'c'], {
      kind: 'added',
      outcome: {
        added: ['a'],
        alreadyMembers: ['b'],
        notAdded: [{ personId: 'c', reason: 'deactivated' }],
      },
    });
    expect(answers.map(({ kind }) => kind)).toEqual(['done', 'already', 'failed']);
    const lost = groupAnswers(['a'], { kind: 'refused', reason: 'unreachable', requestId: null });
    expect(lost).toMatchObject([{ id: 'a', kind: 'failed', again: true }]);
  });

  it('tries again only those that can end differently, and keeps the other answers', () => {
    const first: Answer[] = [
      { id: 'a', kind: 'done' },
      { id: 'b', kind: 'failed', again: true },
      { id: 'c', kind: 'failed' },
    ];
    expect(retryIds(first)).toEqual(['b']);
    expect(merged(first, [{ id: 'b', kind: 'done' }]).map(({ kind }) => kind)).toEqual([
      'done',
      'done',
      'failed',
    ]);
  });
});
