import { describe, expect, it } from 'vitest';
import {
  ADDED,
  ENROLLED,
  ENROLLED_WITH_DUE,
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
      '12 enrolled in Fire safety, 1 was already in, 2 could not be enrolled.',
    ],
    [many(3, 'done'), '3 enrolled in Fire safety.'],
    [many(2, 'already'), '2 were already in Fire safety.'],
    [many(1, 'failed'), '1 could not be enrolled in Fire safety.'],
  ])('is counted in one line that names the course', (answers, text) => {
    expect(summaryOf(answers, ENROLLED, 'Fire safety')).toBe(text);
  });

  it.each([
    [ADDED, [...many(1, 'done'), ...many(1, 'failed')], '1 added to Sales, 1 could not be added.'],
    [ADDED, many(2, 'already'), '2 were already in Sales.'],
    [ENROLLED_WITH_DUE, many(2, 'done'), '2 enrolled or given this date in Sales.'],
    [ENROLLED_WITH_DUE, many(1, 'already'), '1 already had this date in Sales.'],
  ])('names a group too, and says so of a due date', (words, answers, text) => {
    expect(summaryOf(answers, words, 'Sales')).toBe(text);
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
    const failed = groupAnswers(['a'], { kind: 'refused', reason: 'failed', requestId: null });
    expect(failed).toMatchObject([{ id: 'a', kind: 'failed', again: true }]);
  });

  it.each(['unconfirmed', 'unreachable'] as const)(
    'does not retry a group write whose result is %s',
    (reason) => {
      const answers = groupAnswers(['a', 'b'], { kind: 'refused', reason, requestId: null });
      expect(summaryOf(answers, ADDED, 'Sales')).toBe('2 memberships in Sales not confirmed.');
      expect(retryIds(answers)).toEqual([]);
    },
  );

  it('separates uncertain enrollments from refusals and excludes them from retry', () => {
    const answers = enrolledAnswers([
      { userId: 'a', outcome: 'enrolled' },
      { userId: 'b', outcome: 'due_unconfirmed' },
      { userId: 'c', outcome: 'enrolment_unconfirmed' },
      { userId: 'd', outcome: 'unreachable' },
    ]);
    expect(summaryOf(answers, ENROLLED, 'Fire safety')).toBe(
      '1 enrolled in Fire safety, 1 could not be enrolled, 2 enrollments not confirmed.',
    );
    expect(retryIds(answers)).toEqual(['d']);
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
