import { useEffect, useRef } from 'react';
import { isFocusLost } from '../../../../_ui/focus-lost';
import type { Source } from './sources';

export const cardId = (source: Pick<Source, 'id'>): string => `connector-${source.id}`;

/**
 * Connecting an app can take its button away: also when nobody was told, and the page is read again
 * once the dialog is closed. Focus then moves to the button its card has now.
 */
export function useCardFocus(sources: readonly Source[], asked: Source | null): void {
  const last = useRef<Source | null>(null);
  useEffect(() => {
    last.current = asked ?? last.current;
  }, [asked]);
  useEffect(() => {
    if (last.current !== null && isFocusLost()) {
      document.getElementById(cardId(last.current))?.querySelector('button')?.focus();
    }
  }, [sources]);
}
