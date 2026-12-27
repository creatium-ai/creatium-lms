import { useCallback, useState } from 'react';
import type { RefObject } from 'react';

/**
 * How tall an element is by itself. It is read as the element is put on the page, so before it is
 * painted: what is decided by it never moves in sight. Null until then, when nothing may cap it.
 * Gives the ref that fills `own` as well.
 */
export function useOwnHeight<T extends HTMLElement>(own: RefObject<T | null>) {
  const [height, setHeight] = useState<number | null>(null);
  const ref = useCallback(
    (element: T | null) => {
      own.current = element;
      setHeight(element === null ? null : element.offsetHeight);
    },
    [own],
  );
  return [height, ref] as const;
}
