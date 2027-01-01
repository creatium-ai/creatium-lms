'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { JSX } from 'react';
import { Tool } from '../Tool';
import { WRITE_COPY as C } from '../write-copy';
import * as S from '../tool-styles';

function styleOf(editor: Editor) {
  if (editor.isActive('heading', { level: 2 })) {
    return 'heading';
  }
  return editor.isActive('heading', { level: 3 }) ? 'small' : 'text';
}

export function StyleChoice({ editor }: { editor: Editor }): JSX.Element {
  const style = useEditorState({ editor, selector: () => styleOf(editor) });
  const change = (next: string) => {
    const text = editor.chain().focus();
    if (next === 'text') {
      text.setParagraph().run();
    } else {
      text.setHeading({ level: next === 'heading' ? 2 : 3 }).run();
    }
  };
  return (
    <S.Style aria-label={C.style} value={style} onChange={(event) => change(event.target.value)}>
      <option value="text">{C.text}</option>
      <option value="heading">{C.heading}</option>
      <option value="small">{C.smallHeading}</option>
    </S.Style>
  );
}

export function Lists({ editor }: { editor: Editor }): JSX.Element {
  const on = useEditorState({
    editor,
    selector: () => ({
      checks: editor.isActive('taskList'),
      bullets: editor.isActive('bulletList'),
      numbers: editor.isActive('orderedList'),
    }),
  });
  const go = () => editor.chain().focus();
  return (
    <>
      <Tool name="checks" isOn={on.checks} onClick={() => go().toggleTaskList().run()} />
      <Tool name="bullets" isOn={on.bullets} onClick={() => go().toggleBulletList().run()} />
      <Tool name="numbers" isOn={on.numbers} onClick={() => go().toggleOrderedList().run()} />
    </>
  );
}

interface HistoryProps {
  editor: Editor;
  roller?: JSX.Element;
}

export function History({ editor, roller }: HistoryProps): JSX.Element {
  const can = useEditorState({
    editor,
    selector: () => ({ undo: editor.can().undo(), redo: editor.can().redo() }),
  });
  return (
    <>
      <Tool name="undo" disabled={!can.undo} onClick={() => editor.chain().focus().undo().run()} />
      <Tool name="redo" disabled={!can.redo} onClick={() => editor.chain().focus().redo().run()} />
      {roller}
    </>
  );
}
