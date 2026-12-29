'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { MAYBE_YOURS } from '../../../../_ui/lost-answer';
import { useLostTries } from '../../../../_ui/useLostTries';
import { changeUnitAction } from '../_actions/actions';
import type { UnitAction, UnitReason } from '../_actions/rules';
import { resultCopy, type ShownResult } from '../_copy/changes';
import { type OrgTree, useOrgTree } from '../_tree/TreeProvider';
import { TOP } from '../_tree/tree-state';
import { showAsItIs } from './changed-by-others';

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

/** What the dialog says of the last change that was not made. */
function useProblem() {
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<UnitReason | null>(null);
  const clear = (): void => {
    setError(null);
    setRefused(null);
  };
  return { error, setError, refused, setRefused, clear };
}

async function send(action: UnitAction): Promise<ShownResult> {
  try {
    return await changeUnitAction(action);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** Sends a change, and says why it was not made: null when it was. */
function useAsk(tree: Pick<OrgTree, 'dispatch' | 'load'>) {
  const { hear, mayBeMine } = useLostTries();
  return async (action: UnitAction): Promise<{ result: ShownResult; problem: string | null }> => {
    const result = await send(action);
    if (action.kind !== 'create') {
      return { result, problem: resultCopy(result) };
    }
    const place = `${action.parentId}/${action.name}`;
    hear(place, result.kind);
    const isTaken = result.kind === 'refused' && result.refusal.reason === 'name_taken';
    if (isTaken && mayBeMine(place)) {
      const group = action.parentId ?? TOP;
      if (group !== TOP) {
        tree.dispatch({ type: 'expand', id: group });
      }
      void tree.load(group, 'refresh');
      return { result, problem: MAYBE_YOURS };
    }
    return { result, problem: resultCopy(result) };
  };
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
  const { setError, setRefused, ...shown } = useProblem();
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const ask = useAsk(tree);

  const run = async (action: UnitAction): Promise<ShownResult | null> => {
    if (sending.current) {
      return null;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    const { result, problem } = await ask(action);
    sending.current = false;
    setBusy(false);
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
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
    return result;
  };
  return { busy, run, ...shown };
}
