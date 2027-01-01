import { describe, expect, it } from 'vitest';
import { ADDED, groupAnswers, merged, retryIds, summaryOf, type Answer } from '../results';

const many = (count: number, kind: Answer['kind']): Answer[] =>
  Array.from({ length: count }, (_, at) => ({ id: `${kind}${at}`, kind }));

describe('what became of each person', () => {
  it.each([
    [
      [...many(12, 'done'), ...many(1, 'already'), ...many(2, 'failed')],
      '12 added to Sales, 1 was already in, 2 could not be added.',
    ],
    [many(3, 'done'), '3 added to Sales.'],
    [many(2, 'already'), '2 were already in Sales.'],
    [many(1, 'failed'), '1 could not be added to Sales.'],
  ])('is counted in one line that names the group', (answers, text) => {
    expect(summaryOf(answers, ADDED, 'Sales')).toBe(text);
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
