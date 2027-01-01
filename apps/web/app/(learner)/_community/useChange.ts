'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFreshAfterLeaving } from '../../_ui/useFreshAfterLeaving';
import { type Ending, WHY } from './words';

interface Then {
  /** Said once it is done. */
  done?: string;
  /** Where to go, for what has no page any more. */
  to?: string;
}

/** One change at a time, then the page as it is now. Answers whether it was done. */
export function useChange() {
  const router = useRouter();
  const markStale = useFreshAfterLeaving();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, say] = useState<string | null>(null);
  async function run(ask: () => Promise<Ending>, { done, to }: Then = {}): Promise<boolean> {
    if (busy) {
      return false;
    }
    setBusy(true);
    setError(null);
    say(null);
    const ending = await ask().catch((): Ending => 'failed');
    setBusy(false);
    markStale();
    if (ending !== 'done') {
      setError(WHY[ending]);
      return false;
    }
    say(done ?? null);
    if (to === undefined) {
      router.refresh();
    } else {
      router.push(to);
    }
    return true;
  }
  return { busy, error, said, run };
}
export type Changing = ReturnType<typeof useChange>;
