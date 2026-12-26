'use client';

import type { Editor } from '@tiptap/core';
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
            onClick={() =>
              editor
                .chain()
                .command(({ tr }) => Boolean(tr.insertText(sign)))
                .run()
            }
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
