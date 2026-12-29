import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { merged, retryIds, type Answer } from './results';

export type Step =
  | { kind: 'choosing' }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'finished'; answers: Answer[] };

export type Send = (
  ids: readonly string[],
  onProgress: (done: number) => void,
) => Promise<Answer[] | null>;

/** Sends the chosen once, and afterwards only those that can end differently. */
export function useSend(send: Send) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'choosing' });
  const running = useRef(false);

  const run = async (ids: readonly string[], before: readonly Answer[] | null) => {
    if (running.current || ids.length === 0) {
      return;
    }
    running.current = true;
    const total = ids.length;
    setStep({ kind: 'running', done: 0, total });
    const answers = await send(ids, (done) => setStep({ kind: 'running', done, total }));
    running.current = false;
    if (answers === null) {
      setStep(step);
      return;
    }
    setStep({ kind: 'finished', answers: before ? merged(before, answers) : answers });
    refreshAfterChange(router);
  };

  return {
    step,
    start: (ids: readonly string[]) => run(ids, null),
    retry: (answers: readonly Answer[]) => run(retryIds(answers), answers),
  };
}

export type Sending = ReturnType<typeof useSend>;
