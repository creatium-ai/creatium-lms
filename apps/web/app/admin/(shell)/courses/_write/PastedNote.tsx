'use client';

import type { Editor } from '@tiptap/core';
import type { JSX } from 'react';
import { keepAsText } from './paste-html';
import type { Pasted } from './usePasted';
import { WRITE_COPY as C } from './write-copy';
import { Quiet } from './write-styles';

interface PastedNoteProps {
  editor: Editor | null;
  pasted: Pasted;
}

/** Says that code became a page, and takes that back. It goes with the next change. */
export function PastedNote({ editor, pasted: { source } }: PastedNoteProps): JSX.Element | null {
  if (editor === null || source === null) {
    return null;
  }
  return (
    <>
      <span role="status">{C.pastedHtml}</span>
      <Quiet type="button" onClick={() => keepAsText(editor, source)}>
        {C.keepText}
      </Quiet>
    </>
  );
}
