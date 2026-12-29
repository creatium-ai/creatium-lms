import type { MySignIn } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { ChangeProblem, ChangeResult } from './actions';

const LOST: ChangeResult = { kind: 'unreachable' };

/** Sends one change at a time and keeps why it was refused. */
export function useChange(fresh: boolean, onSaved: (signIn: MySignIn) => void) {
  const leaveStale = useFreshAfterLeaving();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ChangeProblem | null>(fresh ? null : 'sign_in_again');
  const send = async (work: () => Promise<ChangeResult>): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const result = await work().catch(() => LOST);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'done') {
      onSaved(result.signIn);
    } else {
      setProblem(result.kind);
    }
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  return { busy, problem, setProblem, send };
}
