import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NO_FACTS } from '../../../../../../test/people';
import type { ListState } from '../../_list/list-state';
import type { ListView, PersonRow } from '../../_list/load';
import { useChoiceOn } from '../useChoice';

const FIRST: ListState = { q: null, status: null, role: null, after: null };
const MAYA: PersonRow = {
  id: 'maya',
  name: 'Maya Ruiz',
  email: 'maya@example.org',
  status: 'active',
  roles: [],
  invite: null,
  ...NO_FACTS,
};
const listAt = (change: Partial<ListState>): ListView => ({
  kind: 'people',
  state: { ...FIRST, ...change },
  people: [MAYA],
  next: null,
  recovered: false,
});

afterEach(cleanup);

/** The list with Maya chosen, and a way to go to another list. */
function mayaChosen() {
  const { result, rerender } = renderHook(
    (view: ListView) => useChoiceOn(view, { enrol: true, group: true }),
    { initialProps: listAt({}) },
  );
  act(() => result.current.choice?.choose(['maya']));
  const chosen = () => [...(result.current.choice?.chosen.keys() ?? [])];
  expect(chosen()).toEqual(['maya']);
  return {
    chosen,
    adder: () => result.current.choice?.add,
    goTo: (change: Partial<ListState>) => rerender(listAt(change)),
  };
}

describe('the choice in a list', () => {
  it.each<[string, Partial<ListState>]>([
    ['search', { q: 'leo' }],
    ['status filter', { status: 'invited' }],
    ['role filter', { role: 'admin' }],
  ])('ends with another %s, and does not come back with the list before', (_what, other) => {
    const { chosen, goTo } = mayaChosen();
    goTo(other);
    expect(chosen()).toEqual([]);
    goTo({});
    expect(chosen()).toEqual([]);
  });

  it('stays from page to page', () => {
    const { chosen, goTo } = mayaChosen();
    goTo({ after: 'next' });
    expect(chosen()).toEqual(['maya']);
    goTo({});
    expect(chosen()).toEqual(['maya']);
  });
});

describe('everyone of the list at once', () => {
  const ARI = { id: 'ari', name: 'Ari Chen' };

  it('comes on top of who is chosen', () => {
    const { chosen, adder } = mayaChosen();
    act(() => adder()?.([ARI]));
    expect(chosen()).toEqual(['maya', 'ari']);
  });

  it('is dropped when the search changed while they were looked up', () => {
    const { chosen, adder, goTo } = mayaChosen();
    const late = adder();
    goTo({ q: 'maya' });
    act(() => late?.([ARI]));
    expect(chosen()).toEqual([]);
  });
});
