import { useState } from 'react';

// Something on the way can answer for the API after the change was made: that reads as failed.
const NO_CLEAR_ANSWER: ReadonlySet<string> = new Set(['unreachable', 'failed']);
const same = (name: string): string => name.trim().toLowerCase();

/**
 * What was added without a clear answer. Added again it can be refused as there already, and that
 * is then no reason to blame somebody else.
 */
export function useLostTries() {
  const [names] = useState(() => new Set<string>());
  return {
    /** `how` is the kind of the answer, or its reason. */
    hear: (name: string, how: string): void => {
      if (NO_CLEAR_ANSWER.has(how)) {
        names.add(same(name));
      }
    },
    mayBeMine: (name: string): boolean => names.has(same(name)),
  };
}
