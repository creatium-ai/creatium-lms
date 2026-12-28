'use client';

import type { PageDoc } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useState, type JSX } from 'react';
import { Starts } from './find-styles';
import { Glossary } from './Glossary';
import { TEMPLATES } from './templates';
import type { Writing } from './useWriting';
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

interface StartProps {
  editor: Editor;
  writing: Pick<Writing, 'title' | 'setTitle'>;
}

export function StartFrom({ editor, writing }: StartProps): JSX.Element | null {
  const isEmpty = useEditorState({ editor, selector: () => canStart(editor) });
  const [isGlossaryOpen, setGlossaryOpen] = useState(false);
  const start = (doc: PageDoc) => {
    if (canStart(editor)) {
      // A letter heading would otherwise become the title of an untitled page.
      if (isGlossaryOpen && !writing.title.trim()) {
        writing.setTitle(C.glossary);
      }
      setGlossaryOpen(false);
      editor
        .chain()
        .setContent(doc, { emitUpdate: true })
        .focus(doc.content[0]?.type === 'contents' ? 'end' : 'start')
        .run();
    }
  };
  return isEmpty ? (
    <Starts
      role="group"
      aria-label={C.startFrom}
      onKeyDown={(event) => {
        // The editor modal stops Escape before the dialog's document listener.
        if (isGlossaryOpen && event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          setGlossaryOpen(false);
        }
      }}
    >
      <span aria-hidden="true">{C.startFrom}</span>
      {TEMPLATES.map(({ name, doc }) => (
        <Quiet key={name} type="button" onClick={() => start(doc)}>
          {name}
        </Quiet>
      ))}
      <Quiet type="button" aria-haspopup="dialog" onClick={() => setGlossaryOpen(true)}>
        {C.glossary}
      </Quiet>
      {isGlossaryOpen && <Glossary onCreate={start} onCancel={() => setGlossaryOpen(false)} />}
    </Starts>
  ) : null;
}
