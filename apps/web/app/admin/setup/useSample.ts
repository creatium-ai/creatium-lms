import { useRef, useState } from 'react';
import { addSampleAction } from './actions';
import { CONTENT } from './copy';

/** Adds the sample, then goes on with the course to open. Asking again never makes a second one. */
export function useSample(onDone: (course: string) => void) {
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
    const course = await addSampleAction().catch(() => null);
    sending.current = false;
    setBusy(false);
    if (course) {
      onDone(course);
    } else {
      setProblem(CONTENT.failed);
    }
  };
  return { busy, problem, add, clear: () => setProblem(null) };
}
