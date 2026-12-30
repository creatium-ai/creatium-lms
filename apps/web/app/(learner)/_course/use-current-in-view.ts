'use client';

import { useEffect, type RefObject } from 'react';

/** Where the list scrolls by itself, it starts where the open item shows. The page stays put. */
export function useCurrentInView(panel: RefObject<HTMLElement | null>, visible: boolean): void {
  useEffect(() => {
    const list = visible ? panel.current : null;
    const row = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !row) {
      return;
    }
    const above = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (above < 0 || above + row.offsetHeight > list.clientHeight) {
      list.scrollTop += above - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [panel, visible]);
}
