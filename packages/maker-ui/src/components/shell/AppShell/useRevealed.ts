import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** Scrolls a list into view when it opens: in a low drawer it would open below the edge, unseen. */
export function useRevealed<T extends HTMLElement>(open: boolean): RefObject<T | null> {
  const list = useRef<T>(null);
  useEffect(() => {
    if (open && list.current && 'scrollIntoView' in list.current) {
      list.current.scrollIntoView({ block: 'nearest' });
    }
  }, [open]);
  return list;
}
