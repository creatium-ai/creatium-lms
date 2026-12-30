import { useRef, useState } from 'react';
import { UNSURE_MESSAGE } from '../_ui/state-copy';
import { addSampleAction, type SampleResult } from './actions';
import { CONTENT, COPY } from './copy';

const LOST = { kind: 'unreachable' } as const;
const WORDS: Readonly<Record<Exclude<SampleResult['kind'], 'added'>, string>> = {
  refused: COPY.refused,
  unreachable: UNSURE_MESSAGE,
  failed: CONTENT.failed,
};

/** Adds the sample, then goes on with the course to open. Asking again never makes a second one. */
export function useSample(organisationId: string, onDone: (course: string, title: string) => void) {
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const add = async (): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const result = await addSampleAction(organisationId).catch(() => LOST);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'added') {
      onDone(result.course, result.title);
    } else {
      setProblem(WORDS[result.kind]);
    }
  };
  return { busy, problem, add, clear: () => setProblem(null) };
}
