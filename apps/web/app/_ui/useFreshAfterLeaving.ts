'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';
import { refreshAfterChange } from '../_update/old-page';
import { useHasLeft } from './useHasLeft';

/**
 * For a change that may have been saved without an answer. The browser keeps the page as it was
 * drawn, so Back would show the old state with nothing said about it. Marked with the function this
 * returns, those pages are dropped when the person leaves, or at once when they have left already:
 * that no answer comes may show only then. Drawing the page anew while it is shown would take the
 * message about it away while the LMS is down.
 */
export function useFreshAfterLeaving(): () => void {
  return useRefreshAfterLeaving().mark;
}

/** Clear an armed refresh when an explicit refresh is taking its place. */
export function useRefreshAfterLeaving() {
  const router = useRouter();
  const isStale = useRef(false);
  const hasLeft = useHasLeft();
  useEffect(
    () => () => {
      if (isStale.current) {
        refreshAfterChange(router);
      }
    },
    [router],
  );
  const mark = useCallback(() => {
    isStale.current = true;
    if (hasLeft.current) {
      refreshAfterChange(router);
    }
  }, [router, hasLeft]);
  const clear = (): void => {
    isStale.current = false;
  };
  return { mark, clear };
}
