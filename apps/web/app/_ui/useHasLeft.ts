import { useEffect, useRef, type RefObject } from 'react';

/** Whether the person has left the page, for an answer that comes only then. */
export function useHasLeft(): Readonly<RefObject<boolean>> {
  const hasLeft = useRef(false);
  useEffect(() => {
    // An effect may be cleaned up and run again while the page is shown, as in strict mode.
    hasLeft.current = false;
    return () => {
      hasLeft.current = true;
    };
  }, []);
  return hasLeft;
}
