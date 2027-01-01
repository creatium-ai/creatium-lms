'use client';

import type { PageDoc } from '@open-lms/contracts';
import type { AnyExtension, Editor } from '@tiptap/core';
import { useEditor } from '@tiptap/react';
import { useRef } from 'react';
import { cleanDoc } from './clean-doc';
import { picturesIn } from './paste';
import { tableLimit } from './table-limit';
import type { Pasted, PasteNotes } from './usePasted';
import { WRITE_COPY as C } from './write-copy';

interface WordsEditorOptions {
  /** What the page can hold. */
  parts: readonly AnyExtension[];
  start: PageDoc;
  write: (doc: PageDoc) => void;
  /** What it is called, and what is said about it. */
  attributes: Record<string, string>;
  notes: PasteNotes;
  pasted: Pasted;
  /** What to do with pictures that are pasted or dropped as files. */
  onPictures: (editor: Editor, files: File[]) => void;
}

/** An editor of ours, with what goes into it and what comes out held to what a page can have. */
export function useWordsEditor(options: WordsEditorOptions): Editor | null {
  const { parts, start, write, attributes, notes, pasted, onPictures } = options;
  const mine = useRef<Editor | null>(null);
  const take = (data: DataTransfer | null): boolean => {
    const files = picturesIn(data);
    const html = data?.getData('text/html') ?? '';
    // Word puts a picture of the words beside the words. Then the words are what is meant.
    if (files.length === 0 || html || mine.current === null) {
      return false;
    }
    onPictures(mine.current, files);
    return true;
  };
  return useEditor({
    extensions: [
      ...parts,
      tableLimit(() => notes.setTableProblem(C.tableLimit)),
      pasted.extension,
    ],
    // Null makes the first empty line. A page without any line has nowhere to write.
    content: start.content.length === 0 ? null : start,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', ...attributes },
      handleKeyDown: () => {
        notes.leaveOut(false);
        notes.setTableProblem(null);
        return false;
      },
      handlePaste: (_view, event) => take(event.clipboardData),
      handleDrop: (_view, event, _slice, isMoved) => !isMoved && take(event.dataTransfer),
    },
    onCreate: ({ editor }) => (mine.current = editor),
    onUpdate: ({ editor }) => write(cleanDoc(editor.getJSON())),
  });
}
