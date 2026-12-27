import { describe, expect, it } from 'vitest';
import { aChild, aUnit } from '../../../../../../test/org-units';
import { emptyTree, TOP, treeReducer, type TreeState } from '../tree-state';

const SALES = aUnit({ name: 'Sales', childCount: 1, memberCount: 2 });
const HARBOUR = aChild(SALES, { name: 'Harbour', memberCount: 3 });
const SUPPORT = aUnit({ name: 'Support' });
const HALF = { enrolments: 2, completed: 1 };

const loadedWith = (): TreeState => {
  const top = treeReducer(emptyTree(), {
    type: 'loaded',
    group: TOP,
    units: [SALES, SUPPORT],
    next: null,
    more: false,
    progress: { [SALES.id]: HALF, [SUPPORT.id]: HALF },
  });
  return treeReducer(top, {
    type: 'loaded',
    group: SALES.id,
    units: [HARBOUR],
    next: null,
    more: false,
    progress: { [HARBOUR.id]: HALF },
  });
};
const known = (state: TreeState) => Object.keys(state.progress).sort();

describe('what the tree knows of how far its teams are', () => {
  it('is what each page of teams brought', () => {
    expect(known(loadedWith())).toEqual([SALES.id, HARBOUR.id, SUPPORT.id].sort());
  });

  it('stays when a team only gets a new name', () => {
    const unit = { ...HARBOUR, name: 'Quay' };
    expect(known(treeReducer(loadedWith(), { type: 'saved', unit }))).toHaveLength(3);
  });

  it('is forgotten for a team whose people changed and for those above, which count them too', () => {
    const unit = { ...HARBOUR, memberCount: 4 };
    expect(known(treeReducer(loadedWith(), { type: 'saved', unit }))).toEqual([SUPPORT.id]);
  });

  it('is forgotten for the teams a team was moved out of and into, and kept for itself', () => {
    const unit = { ...HARBOUR, parentId: SUPPORT.id, path: [{ id: SUPPORT.id, name: 'Support' }] };
    const moved = treeReducer(loadedWith(), { type: 'moved', unit, from: SALES.id });
    expect(known(moved)).toEqual([HARBOUR.id]);
  });
});
