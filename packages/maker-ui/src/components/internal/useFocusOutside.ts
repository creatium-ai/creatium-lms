import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

export interface FocusOutsideOptions {
  active: boolean;
  /** Elements that count as inside (the popup and its trigger). */
  inside: readonly RefObject<HTMLElement | null>[];
  onOutside: () => void;
}

/** Calls `onOutside` when something outside every `inside` element takes the focus. */
export function useFocusOutside({ active, inside, onOutside }: FocusOutsideOptions): void {
  const latest = useRef({ inside, onOutside });
  latest.current = { inside, onOutside };
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const onFocusIn = ({ target }: FocusEvent): void => {
      if (!latest.current.inside.some((ref) => ref.current?.contains(target as Node))) {
        latest.current.onOutside();
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [active]);
}
