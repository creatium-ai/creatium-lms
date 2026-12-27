'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

/**
 * For a change that may have been saved without an answer. The browser keeps the page as it was
 * drawn, so Back would show the old state with nothing said about it. Marked with the function this
 * returns, those pages are dropped when the person leaves, or at once when they have left already:
 * that no answer comes may show only then. Drawing the page anew while it is shown would take the
 * message about it away while the LMS is down.
 */
export function useFreshAfterLeaving(): () => void {
  const router = useRouter();
  const isStale = useRef(false);
  const hasLeft = useRef(false);
  useEffect(() => {
    // An effect may be cleaned up and run again while the page is shown, as in strict mode.
    hasLeft.current = false;
    return () => {
      hasLeft.current = true;
      if (isStale.current) {
        router.refresh();
      }
    };
  }, [router]);
  return useCallback(() => {
    isStale.current = true;
    if (hasLeft.current) {
      router.refresh();
    }
  }, [router]);
}
