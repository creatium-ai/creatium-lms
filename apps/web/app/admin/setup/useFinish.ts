import type { Setup } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { finishSetup } from './actions';
import { COPY } from './copy';

const FAILED = { kind: 'failed' } as const;

/** Marks setup as done. Whatever was skipped stays as it was. */
export function useFinish(organisationId: string, onDone: (setup: Setup) => void) {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const result = await finishSetup(organisationId).catch(() => FAILED);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'saved') {
      onDone(result.setup);
    } else {
      setProblem(result.kind === 'refused' ? COPY.finishRefused : COPY.finishFailed);
    }
  };
  return { busy, problem, run };
}

export type Finish = ReturnType<typeof useFinish>;
