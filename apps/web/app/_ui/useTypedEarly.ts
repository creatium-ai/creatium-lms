import { useLayoutEffect, useRef, type RefObject } from 'react';

export interface EarlyField {
  input: RefObject<HTMLInputElement | null>;
  /** What the form holds. */
  value: string;
  keep: (typed: string) => void;
}

/**
 * Keeps what was typed while the page was still loading its scripts. The form knows nothing of it
 * then, and would empty the field again.
 */
export function useTypedEarly(fields: readonly EarlyField[]): void {
  const isRead = useRef(false);
  useLayoutEffect(() => {
    if (isRead.current) {
      return;
    }
    isRead.current = true;
    for (const { input, value, keep } of fields) {
      const typed = input.current?.value ?? '';
      if (typed !== '' && typed !== value) {
        keep(typed);
      }
    }
  });
}
