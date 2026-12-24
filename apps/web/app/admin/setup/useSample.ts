import { useRef, useState } from 'react';
import { addSampleAction } from './actions';
import { CONTENT, COPY } from './copy';

const FAILED = { kind: 'failed' } as const;

/** Adds the sample, then goes on with the course to open. Asking again never makes a second one. */
export function useSample(organisationId: string, onDone: (course: string) => void) {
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
    const result = await addSampleAction(organisationId).catch(() => FAILED);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'added') {
      onDone(result.course);
    } else {
      setProblem(result.kind === 'refused' ? COPY.refused : CONTENT.failed);
    }
  };
  return { busy, problem, add, clear: () => setProblem(null) };
}
