'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import { Starts } from './find-styles';
import { TEMPLATES } from './templates';
import { WRITE_COPY as C } from './write-copy';
import { Quiet } from './write-styles';

/** On an empty page: ways to start it. They are gone with the first word. */
export function StartFrom({ editor }: { editor: Editor }): JSX.Element | null {
  const isEmpty = useEditorState({ editor, selector: () => editor.isEmpty });
  return isEmpty ? (
    <Starts role="group" aria-label={C.startFrom}>
      <span aria-hidden="true">{C.startFrom}</span>
      {TEMPLATES.map(({ name, doc }) => (
        <Quiet
          key={name}
          type="button"
          onClick={() => editor.chain().setContent(doc, { emitUpdate: true }).focus('start').run()}
        >
          {name}
        </Quiet>
      ))}
    </Starts>
  ) : null;
}
