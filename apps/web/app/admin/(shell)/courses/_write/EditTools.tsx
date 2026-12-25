'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import { WordCount } from './find-styles';
import { Tool } from './Tool';
import type { Panel } from './Toolbar';
import { wordsBetween } from './word-count';
import { countText } from './write-copy';

interface EditToolsProps {
  editor: Editor;
  panel: Panel | null;
  onPanel: (panel: Panel) => void;
}

/** Counted anew at each change, so only drawn where it is seen. */
export function EditTools({ editor, panel, onPanel }: EditToolsProps): JSX.Element {
  const said = useEditorState({
    editor,
    selector: () => {
      const { doc, selection } = editor.state;
      const all = wordsBetween(doc);
      return selection.empty
        ? countText(all)
        : countText(all, wordsBetween(doc, selection.from, selection.to));
    },
  });
  return (
    <>
      <Tool name="find" isOn={panel === 'find'} onClick={() => onPanel('find')} />
      <Tool name="symbol" isOn={panel === 'symbol'} onClick={() => onPanel('symbol')} />
      <WordCount>{said}</WordCount>
    </>
  );
}
