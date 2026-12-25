'use client';

import type { Editor } from '@tiptap/core';
import { useEditor } from '@tiptap/react';
import { useRef } from 'react';
import { cleanDoc } from './clean-doc';
import { EXTENSIONS } from './extensions';
import { preparePaste, losesPictures, picturesIn } from './paste';
import { tableLimit } from './table-limit';
import type { usePictures } from './usePictures';
import type { Writing } from './useWriting';
import { WRITE_COPY as C } from './write-copy';

export type Pictures = ReturnType<typeof usePictures>;

/** The editor, with what goes into it and what comes out held to what a page can have. */
export function usePageEditor({ start, write }: Writing, pictures: Pictures): Editor | null {
  const mine = useRef<Editor | null>(null);
  const take = (data: DataTransfer | null): boolean => {
    const files = picturesIn(data);
    const html = data?.getData('text/html') ?? '';
    pictures.leaveOut(losesPictures(html));
    // Word puts a picture of the words beside the words. Then the words are what is meant.
    if (files.length === 0 || html || mine.current === null) {
      return false;
    }
    void pictures.add(mine.current, files);
    return true;
  };
  return useEditor({
    extensions: [...EXTENSIONS, tableLimit(() => pictures.setTableProblem(C.tableLimit))],
    // Null makes the first empty line. A page without any line has nowhere to write.
    content: start.content.length === 0 ? null : start,
    editorProps: {
      attributes: { 'aria-label': C.body, role: 'textbox', 'aria-multiline': 'true' },
      transformPastedHTML: (html) => {
        const paste = preparePaste(html);
        pictures.setTableProblem(paste.converted ? C.tableConverted : null);
        return paste.html;
      },
      handleKeyDown: () => {
        pictures.leaveOut(false);
        pictures.setTableProblem(null);
        return false;
      },
      handlePaste: (_view, event) => take(event.clipboardData),
      handleDrop: (_view, event, _slice, isMoved) => !isMoved && take(event.dataTransfer),
    },
    onCreate: ({ editor }) => (mine.current = editor),
    onUpdate: ({ editor }) => write(cleanDoc(editor.getJSON())),
  });
}
