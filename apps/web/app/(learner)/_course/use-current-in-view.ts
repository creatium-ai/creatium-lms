'use client';

import { useEffect, type RefObject } from 'react';

/**
 * Where the list scrolls by itself, it starts where the open item shows. The page stays put.
 * `opened` is for a list that opens and closes. One that is always there leaves it out.
 */
export function useCurrentInView(panel: RefObject<HTMLElement | null>, opened?: boolean): void {
  useEffect(() => {
    const list = opened === false ? null : panel.current;
    const row = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !row) {
      return;
    }
    // Somebody who scrolled the list while the page was still loading keeps their place.
    if (opened === undefined && list.scrollTop > 0) {
      return;
    }
    const above = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (above < 0 || above + row.offsetHeight > list.clientHeight) {
      list.scrollTop += above - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [panel, opened]);
}
