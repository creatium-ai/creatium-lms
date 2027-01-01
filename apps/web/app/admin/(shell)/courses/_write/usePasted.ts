'use client';

import type { AnyExtension } from '@tiptap/core';
import { useState } from 'react';
import { pasteHtml } from './paste-html';
import { WRITE_COPY as C } from './write-copy';

/** What an editor says about a paste. */
export interface PasteNotes {
  leaveOut: (areLeftOut: boolean) => void;
  setTableProblem: (problem: string | null) => void;
}

export interface Pasted {
  extension: AnyExtension;
  /** The code that has just become a page. */
  source: string | null;
}

/** How an editor of pages reads a paste, and what it says about it. */
export function usePasted({ leaveOut, setTableProblem }: PasteNotes): Pasted {
  const [source, setSource] = useState<string | null>(null);
  const [extension] = useState(() =>
    pasteHtml({
      source: setSource,
      pictures: leaveOut,
      tables: (areConverted) => setTableProblem(areConverted ? C.tableConverted : null),
    }),
  );
  return { extension, source };
}
