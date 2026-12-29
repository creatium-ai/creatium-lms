'use client';

import { useRef, useState } from 'react';
import type { LinkedKind } from './copy';
import { useLibraryPage, type LibraryPageOptions } from './useLibraryPage';

export interface AddingOptions extends LibraryPageOptions {
  /** Something new is asked for, so what was said last is over. */
  onStart: () => void;
}

/** Adding to the library: first what, then the form for it or the page to write. */
export function useAdding({ shown, onStart, onAdded, onChanged }: AddingOptions) {
  const [asked, setAsked] = useState<LinkedKind | 'choose' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setAsked(null);
  const added = (title: string) => {
    close();
    onAdded(title);
  };
  const page = useLibraryPage({ shown, onAdded: added, onChanged });
  return {
    asked,
    button,
    page,
    added,
    close,
    choose: setAsked,
    open: () => {
      onStart();
      setAsked('choose');
    },
    write: () => {
      close();
      page.write();
    },
  };
}

export type AddingState = ReturnType<typeof useAdding>;
