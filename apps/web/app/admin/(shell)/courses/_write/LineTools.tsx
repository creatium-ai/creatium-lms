'use client';

import type { LineLook } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import { indentLines, lookHere, placeLines } from './line-look';
import { Tool } from './Tool';
import * as S from './tool-styles';
import { WRITE_COPY as C } from './write-copy';

const SIDES = [
  { name: 'alignStart', align: null },
  { name: 'alignCenter', align: 'center' },
  { name: 'alignEnd', align: 'end' },
  { name: 'alignJustify', align: 'justify' },
] as const;

const read = ({ editor }: { editor: Editor }): LineLook => lookHere(editor);

/** Where the chosen lines stand, and how much room is between them. */
export function Alignment({ editor }: { editor: Editor }): JSX.Element {
  const { align = null } = useEditorState({ editor, selector: read });
  return (
    <>
      {SIDES.map((side) => (
        <Tool
          key={side.name}
          name={side.name}
          isOn={align === side.align}
          onClick={() => placeLines(editor, { align: side.align })}
        />
      ))}
    </>
  );
}

export function Indentation({ editor }: { editor: Editor }): JSX.Element {
  return (
    <>
      <Tool name="outdent" onClick={() => indentLines(editor, -1)} />
      <Tool name="indent" onClick={() => indentLines(editor, 1)} />
    </>
  );
}

export function Spacing({ editor }: { editor: Editor }): JSX.Element {
  const { spacing = '' } = useEditorState({ editor, selector: read });
  return (
    <S.Style
      aria-label={C.spacing}
      title={C.spacing}
      value={spacing}
      onChange={({ target }) => placeLines(editor, { spacing: target.value || null })}
    >
      <option value="">{C.normalSpacing}</option>
      <option value="tight">{C.tightSpacing}</option>
      <option value="wide">{C.wideSpacing}</option>
    </S.Style>
  );
}
