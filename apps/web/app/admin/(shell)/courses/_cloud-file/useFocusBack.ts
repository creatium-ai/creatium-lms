'use client';

import { useEffect, useRef, type RefObject } from 'react';

/** Once what was open in its place has closed, `area` takes the focus. */
export function useFocusBack(area: RefObject<HTMLElement | null>, isOpen: boolean): void {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) {
      area.current?.focus();
    }
    wasOpen.current = isOpen;
  }, [area, isOpen]);
}
