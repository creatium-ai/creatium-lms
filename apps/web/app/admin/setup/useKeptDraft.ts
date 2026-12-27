import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { forgetKept, keep, readKept } from '../(shell)/courses/_modules/kept';

interface Owned {
  /** One person in one company. Nobody else is shown it in the same tab. */
  owner: string;
}

export interface KeptDraft<T extends Owned> {
  key: string;
  shape: z.ZodType<T>;
  owner: string;
  /**
   * What is not saved yet. The first that fits in the tab is kept, and none clears it. It must stay
   * the same array while nothing changed.
   */
  drafts: readonly Omit<T, 'owner'>[];
  putBack: (kept: T) => void;
}

/** Keeps a draft of setup in this tab as it changes, and puts it back once after a reload. */
export function useKeptDraft<T extends Owned>(draft: KeptDraft<T>): void {
  const { key, shape, owner, drafts, putBack } = draft;
  const [isRead, setRead] = useState(false);
  // After the first draw, as the server cannot know what the tab kept.
  useEffect(() => {
    const kept = readKept(key, shape, owner);
    if (kept) {
      putBack(kept);
    }
    setRead(true);
  }, []);
  useEffect(() => {
    if (isRead && !drafts.some((one) => keep(key, { ...one, owner }))) {
      forgetKept(key);
    }
  }, [isRead, key, owner, drafts]);
}
