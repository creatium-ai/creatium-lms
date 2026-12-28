import type { OrgUnit } from '@open-lms/contracts';
import type { Heard } from '../../../_form/save-seen';
import type { ShownResult } from '../_copy/changes';
import { groupKeyOf } from '../_tree/tree-state';
import type { useOrgTree } from '../_tree/TreeProvider';

/** Draws a unit with the name, and in the place, that someone else gave it. */
export function showAsItIs(tree: ReturnType<typeof useOrgTree>, unit: OrgUnit): void {
  const place = groupKeyOf(unit);
  const from = tree.now().placedIn[unit.id] ?? place;
  tree.dispatch(from === place ? { type: 'saved', unit } : { type: 'moved', unit, from });
}

/** What the answer to a change says about the unit, in the values of its form. */
export function heardOf<T>(result: ShownResult | null, valuesOf: (unit: OrgUnit) => T): Heard<T> {
  if (result?.kind === 'changed_meanwhile') {
    return { kind: 'moved', now: result.unit && valuesOf(result.unit) };
  }
  return { kind: result?.kind === 'unreachable' ? 'lost' : 'other' };
}
