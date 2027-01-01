'use client';

import type { Editor } from '@tiptap/core';
import { EXTENSIONS } from './extensions';
import type { Pasted } from './usePasted';
import type { usePictures } from './usePictures';
import { useWordsEditor } from './useWordsEditor';
import type { Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';

export type Pictures = ReturnType<typeof usePictures>;

/** The editor of a lesson. Pictures from the computer go into it. */
export function usePageEditor(
  { start, write }: Writing,
  pictures: Pictures,
  pasted: Pasted,
): Editor | null {
  return useWordsEditor({
    parts: EXTENSIONS,
    attributes: { 'aria-label': C.body },
    notes: pictures,
    onPictures: (editor, files) => void pictures.add(editor, files),
    ...{ start, write, pasted },
  });
}
