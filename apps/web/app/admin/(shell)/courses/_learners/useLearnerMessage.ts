import { useState } from 'react';
import type { LearnerRow } from './model';

export interface LearnerMessage {
  text: string;
  /** False when the change did not happen. */
  ok: boolean;
  /** Who was removed. Once they are enrolled again, however that was done, it is not said any more. */
  removed?: string;
}

/** What the last change came to, for as long as it is so. */
export function useLearnerMessage(rows: readonly LearnerRow[] = []) {
  const [message, setMessage] = useState<LearnerMessage | null>(null);
  // The list shows them as enrolled until the page was read again after the removal.
  const [isOut, setIsOut] = useState(false);
  const who = message?.removed;
  const isHere = rows.some(({ userId, removed }) => userId === who && !removed);
  if (who !== undefined && isOut === isHere) {
    setIsOut(!isHere);
    if (isHere) {
      setMessage(null);
    }
  }
  const say = (next: LearnerMessage | null) => {
    setIsOut(false);
    setMessage(next);
  };
  return [message, say] as const;
}
