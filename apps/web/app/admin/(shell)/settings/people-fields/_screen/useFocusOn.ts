import { useCallback, useEffect, useState } from 'react';

/**
 * Moves the focus to what a selector finds, once it is on the page: something new, or a row that
 * was moved, which loses the focus on its way.
 */
export function useFocusOn(): (selector: string) => void {
  const [wanted, setWanted] = useState<{ selector: string } | null>(null);
  useEffect(() => {
    if (wanted) {
      document.querySelector<HTMLElement>(wanted.selector)?.focus();
    }
  }, [wanted]);
  return useCallback((selector: string) => setWanted({ selector }), []);
}
