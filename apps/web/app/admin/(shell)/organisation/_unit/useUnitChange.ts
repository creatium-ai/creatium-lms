'use client';

import type { OrgUnit } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { MAYBE_YOURS } from '../../../../_ui/lost-answer';
import { useLostTries } from '../../../../_ui/useLostTries';
import { changeUnitAction } from '../_actions/actions';
import type { UnitAction, UnitReason } from '../_actions/rules';
import { resultCopy, type ShownResult } from '../_copy/changes';
import { useOrgTree } from '../_tree/TreeProvider';

export interface UnitChange {
  busy: boolean;
  /** Why the last change was not made, or null. */
  error: string | null;
  /** The reason the API gave for refusing the last change, or null. */
  refused: UnitReason | null;
  run: (action: UnitAction) => Promise<void>;
  clear: () => void;
}

async function send(action: UnitAction): Promise<ShownResult> {
  try {
    return await changeUnitAction(action);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** Sends a change, and says why it was not made: null when it was. */
function useAsk() {
  const { hear, mayBeMine } = useLostTries();
  return async (action: UnitAction): Promise<{ result: ShownResult; problem: string | null }> => {
    const result = await send(action);
    if (action.kind !== 'create') {
      return { result, problem: resultCopy(result) };
    }
    const place = `${action.parentId}/${action.name}`;
    hear(place, result.kind);
    const isTaken = result.kind === 'refused' && result.refusal.reason === 'name_taken';
    return { result, problem: isTaken && mayBeMine(place) ? MAYBE_YOURS : resultCopy(result) };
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
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<UnitReason | null>(null);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const ask = useAsk();

  const run = async (action: UnitAction): Promise<void> => {
    if (sending.current) {
      return;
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
    } else if (result.kind === 'gone' && action.kind !== 'create') {
      close();
      tree.dispatch({ type: 'deleted', id: action.id });
      tree.announce(problem ?? '');
      tree.focusTree();
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  const clear = (): void => {
    setError(null);
    setRefused(null);
  };
  return { busy, error, refused, run, clear };
}
