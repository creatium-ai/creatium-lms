'use client';

import { useCallback, useEffect, useRef } from 'react';
import { isFocusLost } from './focus-lost';

export interface FocusKept {
  /** What the list shows now: another one each time it is read again. */
  shown: unknown;
  /** A question or a form is open, and has the focus. */
  asking: boolean;
  /** Finds what takes the focus when the row is gone: the same function each time. */
  list: () => HTMLElement | null;
}

/**
 * A change can take its row out of the list, and the focus with it. Call what this gives once such
 * a change is saved: when the list is then drawn without the row, the list gets the focus. A row
 * that is still there keeps it.
 */
export function useFocusKept({ shown, asking, list }: FocusKept): () => void {
  /** The list as it was when the change was saved, until the next one was drawn. */
  const savedOver = useRef<{ shown: unknown } | null>(null);
  const latest = useRef(shown);
  useEffect(() => {
    latest.current = shown;
    const saved = savedOver.current;
    if (saved === null || asking) {
      return;
    }
    if (isFocusLost()) {
      savedOver.current = null;
      list()?.focus({ preventScroll: true });
    } else if (saved.shown !== shown) {
      savedOver.current = null;
    }
  }, [shown, asking, list]);
  return useCallback(() => {
    savedOver.current = { shown: latest.current };
  }, []);
}
