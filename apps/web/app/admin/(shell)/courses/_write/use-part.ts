import type { Editor } from '@tiptap/core';
import { useState, type FormEvent } from 'react';
import { chosenPart } from './inline-parts';
import { keepSelectedBlock } from './put';

interface PartOptions {
  editor: Editor;
  onClose: () => void;
  name: 'math' | 'footnote';
  /** Where the part keeps what is typed. */
  key: 'tex' | 'text';
}

/** What is typed, and what it does: a new part at the cursor, or the chosen one anew. */
export function usePart({ editor, onClose, name, key }: PartOptions) {
  const [isNew] = useState(() => chosenPart(editor)?.name !== name);
  const [typed, setTyped] = useState(() =>
    isNew ? '' : String(editor.getAttributes(name)[key] ?? ''),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const text = typed.trim();
    if (text !== '' && isNew) {
      keepSelectedBlock(editor);
    }
    const go = editor.chain().focus();
    if (text === '') {
      (isNew ? go : go.deleteSelection()).run();
    } else if (isNew) {
      go.insertContent({ type: name, attrs: { [key]: text } }).run();
    } else {
      const { to } = editor.state.selection;
      go.updateAttributes(name, { [key]: text })
        .setTextSelection(to)
        .run();
    }
    onClose();
  };
  const cancel = () => {
    editor.chain().focus().setTextSelection(editor.state.selection.to).run();
    onClose();
  };
  return { isNew, typed, setTyped, submit, cancel };
}
