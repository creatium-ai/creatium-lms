import type { Editor } from '@tiptap/core';

/** A note around what is chosen, or an empty one where a note cannot go around it. */
export function putNote(editor: Editor): void {
  if (editor.isActive('note')) {
    editor.chain().focus().lift('note').run();
  } else if (!editor.chain().focus().wrapIn('note').run()) {
    const note = { type: 'note', content: [{ type: 'paragraph' }] };
    editor.chain().focus().insertContent(note).run();
  }
}
