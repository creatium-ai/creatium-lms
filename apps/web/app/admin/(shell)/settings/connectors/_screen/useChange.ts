'use client';

import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import type { ConnectorChange } from '../_actions/change';
import { problemText } from './copy';

export interface Change {
  busy: boolean;
  /** Why the last change was not made, or null. */
  problem: string | null;
  run: (send: () => Promise<ConnectorChange>) => Promise<void>;
}

async function resultOf(send: () => Promise<ConnectorChange>): Promise<ConnectorChange> {
  try {
    return await send();
  } catch {
    // Also thrown when only the answer was lost, so the change may have been made.
    return { kind: 'unreachable' };
  }
}

/** Sends one change at a time, and says why when it was not made. */
export function useChange(onDone: () => void): Change {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  const leaveStale = useFreshAfterLeaving();
  const run: Change['run'] = async (send) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const result = await resultOf(send);
    sending.current = false;
    setBusy(false);
    setProblem(problemText(result));
    if (result.kind === 'done') {
      onDone();
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  return { busy, problem, run };
}
