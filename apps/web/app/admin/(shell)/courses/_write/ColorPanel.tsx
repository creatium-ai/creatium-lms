'use client';

import type { PageColor } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import * as S from './color-styles';
import { Panel, Quiet } from './write-styles';
import { colorOf } from './word-marks';
import { WRITE_COPY as C } from './write-copy';

export type ColorKind = 'color' | 'highlight';

interface ColorPanelProps {
  editor: Editor;
  kind: ColorKind;
  onClose: () => void;
}

const NAMED = [
  { value: 'main', label: C.mainColor },
  { value: 'accent', label: C.accentColor },
  { value: 'gray', label: C.gray },
] as const;
const START = '#10515A';

interface NamedProps {
  kind: ColorKind;
  now: PageColor | null;
  choose: (color: PageColor) => void;
}

const Named = ({ kind, now, choose }: NamedProps): JSX.Element[] =>
  NAMED.map(({ value, label }) => (
    <S.Swatch
      key={value}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={now === value}
      data-kind={kind}
      data-name={value}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => choose(value)}
    />
  ));

/** The colors of the company, any other one, and none. The words stay chosen all the while. */
export function ColorPanel({ editor, kind, onClose }: ColorPanelProps): JSX.Element {
  const now = useEditorState({
    editor,
    selector: () => colorOf(editor.getAttributes(kind).color),
  });
  const own = now?.startsWith('#') ? now : null;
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
      <Named kind={kind} now={now} choose={choose} />
      <S.Own title={C.ownColor} data-on={own !== null || undefined}>
        <input
          type="color"
          aria-label={C.ownColor}
          value={own ?? START}
          onChange={({ target }) => choose(colorOf(target.value))}
        />
      </S.Own>
      <Quiet type="button" disabled={now === null} onClick={() => choose(null)}>
        {C.noColor}
      </Quiet>
      <S.End>
        <Quiet type="button" onClick={leave}>
          {C.close}
        </Quiet>
      </S.End>
    </Panel>
  );
}
