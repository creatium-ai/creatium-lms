import type { Editor } from '@tiptap/core';

const BOXES = ['note', 'details', 'table'];

/** A box holds only words. What cannot be in it goes on a new line after it. */
export function leaveBox(editor: Editor): void {
  const { $from, $to } = editor.state.selection;
  if ($from.depth > 1 && BOXES.includes($from.node(1).type.name)) {
    const after = $to.after(1);
    editor
      .chain()
      .insertContentAt(after, { type: 'paragraph' })
      .setTextSelection(after + 1)
      .run();
  }
}

const LINE = { type: 'paragraph' };
const NOTE = { type: 'note', content: [LINE] };
const FOLD = {
  type: 'details',
  content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [LINE] }],
};

/** A note around what is chosen, or an empty one where a note cannot go around it. */
export function putNote(editor: Editor): void {
  if (editor.isActive('note')) {
    editor.chain().focus().lift('note').run();
    return;
  }
  leaveBox(editor);
  if (!editor.chain().focus().wrapIn('note').run()) {
    editor.chain().focus().insertContent(NOTE).run();
  }
}

/** The same for a fold-out, whose title is what to write first. */
export function putFold(editor: Editor): void {
  if (editor.isActive('details')) {
    editor.chain().focus().unsetDetails().run();
    return;
  }
  leaveBox(editor);
  if (!editor.chain().focus().setDetails().run()) {
    editor.chain().focus().insertContent(FOLD).run();
  }
}

export function putTable(editor: Editor): void {
  leaveBox(editor);
  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
}
