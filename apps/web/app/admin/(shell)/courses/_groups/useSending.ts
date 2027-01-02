'use client';

import { useRef, useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import type { Answer, Refused } from './change';
import { whyText } from './groups-copy';

const LOST: Refused = { kind: 'refused', why: 'unreachable' };

/** One question to the server at a time, and why the last one came to nothing. */
export function useSending() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false);
  /** Null when it was refused, or when this page is from before an update. */
  const send = async <T>(ask: () => Promise<Answer<T>>): Promise<{ data: T } | null> => {
    if (sending.current) {
      return null;
    }
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const answer = await unlessOld<Answer<T>>(ask(), LOST);
    sending.current = false;
    setBusy(false);
    if (answer?.kind !== 'ok') {
      setProblem(answer && whyText(answer.why));
      return null;
    }
    return { data: answer.data };
  };
  return { busy, problem, send, say: setProblem };
}
