import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { putBlock } from './put-block';

const BOXES = ['blockquote'];

/**
 * A new line after the box with the cursor, or after what is chosen as one thing, such as a picture.
 * A box holds only words, and nothing new takes the place of what is there.
 */
function leaveBox(editor: Editor): void {
  const { selection } = editor.state;
  const { $from, $to } = selection;
  const isIn = $from.depth > 1 && BOXES.includes($from.node(1).type.name);
  if (isIn || selection instanceof NodeSelection) {
    const after = isIn ? $to.after(1) : selection.to;
    editor
      .chain()
      .insertContentAt(after, { type: 'paragraph' })
      .setTextSelection(after + 1)
      .run();
  }
}

/** A picture or another part that is one thing. */
export function putPart(editor: Editor, part: Parameters<typeof putBlock>[1]): void {
  leaveBox(editor);
  putBlock(editor, part);
}

export function putQuote(editor: Editor): void {
  leaveBox(editor);
  editor.chain().focus().toggleBlockquote().run();
}
