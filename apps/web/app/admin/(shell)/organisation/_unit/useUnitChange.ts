'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { Heard } from '../../../_form/save-seen';
import { changeUnitAction } from '../_actions/actions';
import type { UnitAction, UnitReason } from '../_actions/rules';
import { resultCopy, type ShownResult } from '../_copy/changes';
import { groupKeyOf } from '../_tree/tree-state';
import { useOrgTree } from '../_tree/TreeProvider';

export interface UnitChange {
  busy: boolean;
  /** Why the last change was not made, or null. */
  error: string | null;
  /** The reason the API gave for refusing the last change, or null. */
  refused: UnitReason | null;
  /** How it ended, or null when another change was still on its way. */
  run: (action: UnitAction) => Promise<ShownResult | null>;
  clear: () => void;
}

async function send(action: UnitAction): Promise<ShownResult> {
  try {
    return await changeUnitAction(action);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** Draws a unit with the name, and in the place, that someone else gave it. */
function showAsItIs(tree: ReturnType<typeof useOrgTree>, unit: OrgUnit): void {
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

/**
 * Sends one change at a time. `onDone` gets the unit after it, or null after a delete. When the
 * unit is gone there is nothing left to change, so the dialog is closed.
 */
export function useUnitChange(
  onDone: (unit: OrgUnit | null) => void,
  close: () => void,
): UnitChange {
  const tree = useOrgTree();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<UnitReason | null>(null);
  const sending = useRef(false);

  const run = async (action: UnitAction): Promise<ShownResult | null> => {
    if (sending.current) {
      return null;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    const result = await send(action);
    sending.current = false;
    setBusy(false);
    const problem = resultCopy(result);
    setError(problem);
    setRefused(result.kind === 'refused' ? result.refusal.reason : null);
    if (result.kind === 'done') {
      onDone(result.unit);
    } else if (result.kind === 'changed_meanwhile' && result.unit) {
      showAsItIs(tree, result.unit);
    } else if (result.kind === 'gone' && action.kind !== 'create') {
      close();
      tree.dispatch({ type: 'deleted', id: action.id });
      tree.announce(problem ?? '');
      tree.focusTree();
    }
    return result;
  };
  const clear = (): void => {
    setError(null);
    setRefused(null);
  };
  return { busy, error, refused, run, clear };
}
