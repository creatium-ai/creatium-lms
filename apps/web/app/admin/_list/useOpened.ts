'use client';

import { useEffect, useRef } from 'react';

/**
 * Opens what the address asked for, once. The address is then that of the list: the page can be
 * loaded again, or the same thing asked for again, and each does what it says.
 */
export function useOpened<T>(
  asked: T | undefined,
  listHref: string,
  open: (item: T) => void,
): void {
  const opened = useRef<T | undefined>(undefined);
  useEffect(() => {
    if (asked !== undefined && opened.current !== asked) {
      opened.current = asked;
      open(asked);
      window.history.replaceState(null, '', listHref);
    }
  });
}
