'use client';

import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { timesClosed } from '../../../../_update/old-page';

/**
 * A screen whose script comes only once it is shown. `next/dynamic` keeps a failure for good and
 * hands it to the error screen, which would take everything around it away.
 */
export function lateScreen<Props>(load: () => Promise<{ default: ComponentType<Props> }>) {
  type Screen = ComponentType<Props>;
  // Kept for the next time it opens.
  let loaded: Screen | null = null;
  return function useLateScreen() {
    const [screen, setScreen] = useState<Screen | null>(() => loaded);
    const [failedAt, setFailedAt] = useState<number | null>(null);
    const loadAgain = useCallback(async () => {
      const step = timesClosed();
      setFailedAt(null);
      try {
        loaded = (await load()).default;
        setScreen(() => loaded);
      } catch {
        setFailedAt(step);
      }
    }, []);
    useEffect(() => {
      if (loaded === null) {
        void loadAgain();
      }
    }, [loadAgain]);
    return { screen, failedAt, load: loadAgain };
  };
}
