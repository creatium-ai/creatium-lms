'use client';

import { useState } from 'react';
import type { Answer } from '../actions';
import { FAILED, LIMIT } from '../words';

/** One change at a time, then the conversation as it is now. */
export function useChange(look: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [told, tell] = useState<string | null>(null);
  async function run(change: () => Promise<Answer>, done: string | null = null): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    const answer = await change().catch((): Answer => 'failed');
    tell({ done, limit: LIMIT, failed: FAILED }[answer]);
    await look();
    setBusy(false);
  }
  return { busy, told, run };
}
export type Change = ReturnType<typeof useChange>;
