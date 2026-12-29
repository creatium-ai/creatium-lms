import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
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

// A footnote annotates a selection. Never replace the selected words or the whole page.
function prepareInsertion(editor: Editor, name: PartOptions['name']): void {
  const { selection } = editor.state;
  if (name === 'footnote' && !selection.empty && !(selection instanceof NodeSelection)) {
    editor.commands.setTextSelection(selection.to);
  }
  keepSelectedBlock(editor);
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
      prepareInsertion(editor, name);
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
