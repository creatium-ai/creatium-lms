'use client';

import type { PageColor } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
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

/** The color of the chosen words, or of what is under them. */
export function ColorPanel({ editor, kind, onClose }: ColorPanelProps): JSX.Element {
  const now = useEditorState({
    editor,
    selector: () => colorOf(editor.getAttributes(kind).color),
  });
  const choose = (color: PageColor | null) => {
    const go = editor.chain();
    (color === null ? go.unsetMark(kind) : go.setMark(kind, { color })).run();
  };
  const leave = () => {
    editor.commands.focus();
    onClose();
  };
  return (
    <Panel as="div" role="group" aria-label={C[kind]}>
      <Swatches kind={kind} now={now} choose={choose} />
      <End>
        <Quiet type="button" onClick={leave}>
          {C.close}
        </Quiet>
      </End>
    </Panel>
  );
}
