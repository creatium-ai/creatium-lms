'use client';

import { useRef, useState } from 'react';
import type { FormKind } from './copy';
import { uploadSession } from './package-choices';
import { useLibraryPage, type LibraryPageOptions } from './useLibraryPage';

export interface AddingOptions extends LibraryPageOptions {
  /** Something new is asked for, so what was said last is over. */
  onStart: () => void;
}

/** A package has no form: its upload says what it is called. */
type Asked = FormKind | 'package';

/** Adding to the library: first what, then the form for it or the page to write. */
export function useAdding({ shown, onStart, onAdded, onChanged }: AddingOptions) {
  const [asked, setAsked] = useState<Asked | 'choose' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { current: packages } = useRef(uploadSession());
  const close = () => setAsked(null);
  const added = (title: string) => {
    close();
    onAdded(title);
  };
  const page = useLibraryPage({ shown, onAdded: added, onChanged });
  return {
    asked,
    button,
    packages,
    page,
    added,
    close,
    /** The upload went past the pages of the web app, so they still have the list without it. */
    addedPackage: (title: string) => {
      added(title);
      onChanged();
    },
    choose: (kind: Asked) => setAsked(kind),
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
