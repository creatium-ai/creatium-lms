'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * For a change that may have been saved without an answer. The browser keeps the page as it was
 * drawn, so Back would show the old state with nothing said about it. Marked with the function this
 * returns, those pages are dropped when the person leaves. Drawing them anew at once would take the
 * message about it away while the LMS is down.
 */
export function useFreshAfterLeaving(): () => void {
  const router = useRouter();
  const isStale = useRef(false);
  useEffect(
    () => () => {
      if (isStale.current) {
        router.refresh();
      }
    },
    [router],
  );
  return () => {
    isStale.current = true;
  };
}
