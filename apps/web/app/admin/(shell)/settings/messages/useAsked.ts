'use client';

import { useState } from 'react';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import type { Saved } from './actions';

const ERRORS = {
  conflict: 'Another admin changed this. Reload to see it as it is now.',
  failed: 'We could not confirm the change. Reload to see it as it is now.',
};

/** A question before a change, and what came of it. */
export function useAsked(change: () => Promise<Saved>) {
  const [asked, ask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const markStale = useFreshAfterLeaving();
  async function confirm(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    const saved = await change().catch((): Saved => 'failed');
    setBusy(false);
    ask(false);
    setError(saved === 'saved' ? null : ERRORS[saved]);
    if (saved !== 'saved') {
      markStale();
    }
  }
  return { asked, ask, busy, error, confirm: () => void confirm() };
}
