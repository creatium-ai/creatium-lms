'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { Draft } from './draft';
import type { Asking } from './useEditor';

/** Where the page says why a save did not work. It is over the list, often out of sight. */
export const REASON = '[role="alert"][tabindex="-1"]';

/** Puts focus where the last change was made, as what had it may be gone or somewhere else. */
export function useFocusAfter(draft: Draft, asking: Asking | null) {
  const list = useRef<HTMLOListElement>(null);
  const wanted = useRef<string | null>(null);
  const isDue = useRef(false);
  const find = () =>
    wanted.current ? (list.current?.querySelector<HTMLElement>(wanted.current) ?? null) : null;
  useEffect(() => {
    if (!isDue.current || !wanted.current || asking) {
      return;
    }
    isDue.current = false;
    // Without a list, what asks for the first lesson stands in for its module.
    (find() ?? document.querySelector<HTMLElement>(wanted.current))?.focus();
  }, [draft, asking]);
  // A dialog asks for it as it closes. Null: the button that opened it.
  const back = useMemo(
    () => ({
      get current() {
        return find();
      },
    }),
    [],
  );
  const focusOn = (selector: string | null) => {
    wanted.current = selector;
    isDue.current = selector !== null;
  };
  return { list, back, focusOn };
}
