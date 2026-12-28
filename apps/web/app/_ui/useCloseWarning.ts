'use client';

import { useLayoutEffect } from 'react';

/**
 * Asks before a reload or a closed tab loses something. A layout effect: it is in place the moment
 * the page shows that there is something to lose.
 */
export function useCloseWarning(active: boolean): void {
  useLayoutEffect(() => {
    if (!active) {
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);
}
