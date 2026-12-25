import type { Setup } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { UNSURE_MESSAGE } from '../_ui/state-copy';
import { finishSetup, type SaveProblem } from './actions';
import { COPY } from './copy';

const LOST = { kind: 'unreachable' } as const;
const WORDS: Partial<Record<SaveProblem, string>> = {
  refused: COPY.refused,
  company_changed: COPY.otherLms,
  unreachable: UNSURE_MESSAGE,
};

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
    const result = await finishSetup(organisationId).catch(() => LOST);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'saved') {
      onDone(result.setup);
    } else {
      setProblem(WORDS[result.kind] ?? COPY.finishFailed);
    }
  };
  return { busy, problem, run };
}

export type Finish = ReturnType<typeof useFinish>;
