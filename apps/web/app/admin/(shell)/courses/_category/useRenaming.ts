'use client';

import { useState } from 'react';
import type { SectionMessage } from '../_course/section-parts';
import { goneText, renamedText } from './category-copy';
import type { RenameEnd } from './useRenameForm';

/** The category being renamed on the list, and what came of the last one. */
export function useRenaming() {
  const [asked, setAsked] = useState<string | null>(null);
  const [said, setSaid] = useState<SectionMessage | null>(null);
  return {
    asked,
    said,
    ask: (category: string) => {
      setSaid(null);
      setAsked(category);
    },
    close: () => setAsked(null),
    end: (category: string, end: RenameEnd) => {
      setAsked(null);
      const ok = end.kind === 'renamed';
      setSaid({ ok, text: ok ? renamedText(category, end.as) : goneText(category) });
    },
  };
}

export type Renaming = ReturnType<typeof useRenaming>;
