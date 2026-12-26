'use client';

import { useRef, useState } from 'react';
import type { SectionMessage } from '../_course/section-parts';
import { goneText, renamedText } from './category-copy';
import { redrawCategoriesAction } from './actions';
import { afterTries, type Tried } from './lost-rename';
import type { RenameEnd } from './useRenameForm';

/** The category being renamed on the list, and what came of the last one. */
export function useRenaming() {
  const [asked, setAsked] = useState<string | null>(null);
  const [said, setSaid] = useState<SectionMessage | null>(null);
  // Kept here, so that they are known also after the dialog is closed and opened again.
  const tries = useRef<Tried[]>([]);
  const gone = async (category: string) => {
    const tried = tries.current.filter(({ from }) => from === category);
    setSaid(
      tried.length ? await afterTries(category, tried) : { ok: false, text: goneText(category) },
    );
  };
  return {
    asked,
    said,
    ask: (category: string) => {
      setSaid(null);
      setAsked(category);
    },
    close: () => setAsked(null),
    lose: (tried: Tried) => {
      tries.current.push(tried);
      // It may have been saved. Where this cannot be sent either, the next press does it.
      void redrawCategoriesAction().catch(() => undefined);
    },
    end: (category: string, end: RenameEnd) => {
      setAsked(null);
      if (end.kind === 'renamed') {
        setSaid({ ok: true, text: renamedText(category, end.as) });
      } else {
        void gone(category);
      }
    },
  };
}

export type Renaming = ReturnType<typeof useRenaming>;
