import { useEffect } from 'react';

/** Acted on once; the mark then leaves the address so a reload does not repeat it. */
export function useMarkOnce(isMarked: boolean): void {
  useEffect(() => {
    if (isMarked) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [isMarked]);
}
