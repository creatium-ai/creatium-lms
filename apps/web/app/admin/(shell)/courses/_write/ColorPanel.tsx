'use client';

import type { PageColor } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect, type JSX } from 'react';
import { End } from './color-styles';
import { Swatches } from './Swatches';
import { colorOf } from './word-marks';
import { Panel, Quiet } from './write-styles';
import { WRITE_COPY as C } from './write-copy';

interface ColorPanelProps {
  editor: Editor;
  kind: 'color' | 'highlight';
  onClose: () => void;
}

// Clicking the selection bar leaves focus in the page until the user tabs into a panel.
function usePageEscape(editor: Editor, close: () => void) {
  useEffect(() => {
    const { dom } = editor.view;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    dom.addEventListener('keydown', key);
    return () => dom.removeEventListener('keydown', key);
  }, [editor, close]);
}

/** The color of the chosen words, or of what is under them. */
export function ColorPanel({ editor, kind, onClose }: ColorPanelProps): JSX.Element {
  usePageEscape(editor, onClose);
  const now = useEditorState({
    editor,
    selector: () => colorOf(editor.getAttributes(kind).color),
  });
  const choose = (color: PageColor | null) => {
    const go = editor.chain();
    (color === null ? go.unsetMark(kind) : go.setMark(kind, { color })).run();
  };
  const leave = () => {
    onClose();
    editor.view.focus();
  };
  return (
    <Panel
      as="div"
      role="group"
      aria-label={C[kind]}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          leave();
        }
      }}
    >
      <Swatches kind={kind} now={now} choose={choose} />
      <End>
        <Quiet type="button" onClick={leave}>
          {C.close}
        </Quiet>
      </End>
    </Panel>
  );
}
