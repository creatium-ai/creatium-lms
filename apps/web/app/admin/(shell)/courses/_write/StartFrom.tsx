'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { PageDoc } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { DraftPage } from './DraftPage';
import { Starts } from './find-styles';
import { TEMPLATES } from './templates';
import { WRITE_COPY as C } from './write-copy';
import { Quiet } from './write-styles';

// A table or note with no words is still someone's work. Only replace the initial paragraph.
function canStart(editor: Editor): boolean {
  const { doc } = editor.state;
  return (
    doc.childCount === 1 &&
    doc.firstChild?.type.name === 'paragraph' &&
    doc.firstChild.content.size === 0
  );
}

export function StartFrom({ editor }: { editor: Editor }): JSX.Element | null {
  const isEmpty = useEditorState({ editor, selector: () => canStart(editor) });
  return isEmpty ? <Choices editor={editor} /> : null;
}

function Choices({ editor }: { editor: Editor }): JSX.Element {
  const [drafting, setDrafting] = useState(false);
  const insert = (doc: PageDoc) => {
    if (canStart(editor)) {
      editor.chain().setContent(doc, { emitUpdate: true }).focus('start').run();
    }
  };
  const close = () => {
    setDrafting(false);
    editor.commands.focus();
  };
  return drafting ? (
    <DraftPage onInsert={insert} onClose={close} />
  ) : (
    <Starts role="group" aria-label={C.startFrom}>
      <span aria-hidden="true">{C.startFrom}</span>
      {TEMPLATES.map(({ name, doc }) => (
        <Quiet key={name} type="button" onClick={() => insert(doc)}>
          {name}
        </Quiet>
      ))}
      <Quiet type="button" onClick={() => setDrafting(true)}>
        {C.draft}
      </Quiet>
    </Starts>
  );
}
