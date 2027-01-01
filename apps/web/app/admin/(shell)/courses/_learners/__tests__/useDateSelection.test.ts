import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { toRow } from '../model';
import { useDateSelection } from '../useDateSelection';

const first = toRow(aLearner());
const alex = aLearner({
  displayName: 'Alex',
  enrolmentId: '33333333-3333-4333-8333-333333333302',
  userId: '22222222-2222-4222-8222-222222222202',
});
const second = toRow(alex);
const later = '2099-03-18T23:59:59.000Z';

it.each([
  ['removed', [toRow(aLearner({ removedAt: later }))]],
  ['managed by a rule', [toRow(aLearner({ byHand: false }))]],
  ['no longer listed', []],
] as const)('requires a fresh selection after a learner is %s', (_, unavailable) => {
  const { result, rerender } = renderHook(useDateSelection, { initialProps: [first, second] });
  const selectBoth = () => result.current.selection?.onChange([first.key, second.key]);
  act(selectBoth);
  expect(result.current.chosen).toEqual([first, second]);

  const updated = toRow({ ...alex, ownDueAt: later, dueAt: later });
  rerender([...unavailable, updated]);
  expect(result.current.chosen).toEqual([second]);

  const returned = toRow(aLearner({ ownDueAt: later, dueAt: later }));
  rerender([returned, updated]);
  expect(result.current.selection?.selected).toEqual([second.key]);

  // A deliberate new choice uses the fresh date, but the other learner keeps the original date.
  act(selectBoth);
  expect(result.current.chosen).toEqual([returned, second]);
});

it('keeps somebody whose due date comes from a rule when the list is refreshed', () => {
  const byRule = aLearner({ byHand: false });
  const row = toRow(byRule);
  const { result, rerender } = renderHook(useDateSelection, { initialProps: [row, second] });
  act(() => result.current.selection?.onChange([row.key]));
  expect(result.current.chosen).toEqual([row]);
  expect(result.current.hasDates).toBe(false);

  rerender([toRow({ ...byRule, dueAt: later }), second]);
  expect(result.current.chosen).toEqual([row]);
});
