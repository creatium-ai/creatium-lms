'use client';

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import type { JSX } from 'react';
import { Sign, Symbols } from './find-styles';
import { Panel, Quiet } from './write-styles';
import { WRITE_COPY as C } from './write-copy';

/** What a keyboard does not have: marks, arrows, money, sums, Greek letters and a few signs. */
const SIGNS = [
  ...'…–•·§¶†‡©®™°′″«»“”‘’¡¿',
  ...'←→↑↓↔⇐⇒⇔',
  ...'€£¥₹¢₩₽₺',
  ...'±×÷=≠≈≤≥∞√∑∏∫∂∆∈∉∩∪⊂∅¼½¾‰',
  ...'αβγδεθλμπρσφωΔΣΩ',
  ...'✓✗★☆●○■□▲▼♥',
];

interface SymbolPanelProps {
  editor: Editor;
  onClose: () => void;
}

/** Inserting a sign should never replace a selected block or a range of table cells. */
export function insertSign(editor: Editor, sign: string): boolean {
  const selection = editor.state.selection;
  if (!(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) {
    return false;
  }
  return editor.commands.command(({ tr }) => Boolean(tr.insertText(sign)));
}

/** Puts a sign at the cursor. It stays open, as one is often not enough. */
export function SymbolPanel({ editor, onClose }: SymbolPanelProps): JSX.Element {
  return (
    <Panel as="div" role="group" aria-label={C.symbol}>
      <Symbols>
        {SIGNS.map((sign) => (
          <Sign
            key={sign}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insertSign(editor, sign)}
          >
            {sign}
          </Sign>
        ))}
      </Symbols>
      <Quiet type="button" onClick={onClose}>
        {C.close}
      </Quiet>
    </Panel>
  );
}
