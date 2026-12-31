import type { Editor, JSONContent } from '@tiptap/core';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { putBlock } from './put-block';

const BOXES = ['blockquote', 'note', 'details', 'table'];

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

// A fold-out title accepts text only. Keep its title and answer together.
export function keepSelectedBlock(editor: Editor): void {
  const { selection } = editor.state;
  const { $from, $to } = selection;
  const math = editor.schema.nodes.math;
  const takesMath = (pos: typeof $from) => math && pos.parent.type.contentMatch.matchType(math);
  if (
    (selection instanceof NodeSelection && selection.node.isBlock) ||
    !takesMath($from) ||
    !takesMath($to)
  ) {
    leaveBox(editor);
  }
}

/** A picture or another part that is one thing. */
export function putPart(
  editor: Editor,
  part: Parameters<typeof putBlock>[1],
  options?: Parameters<typeof putBlock>[2],
): void {
  leaveBox(editor);
  putBlock(editor, part, options);
}

export function putQuote(editor: Editor): void {
  leaveBox(editor);
  editor.chain().focus().toggleBlockquote().run();
}

/** After the block with the cursor, or on its empty line. The cursor goes to where the box starts. */
function putBox(editor: Editor, box: JSONContent): void {
  const { $to, to } = editor.state.selection;
  const at = $to.depth > 0 && $to.parent.childCount > 0 ? $to.after(1) : to;
  editor
    .chain()
    .focus()
    .insertContentAt(at, box)
    .command(({ tr }) => {
      const start = tr.selection.$from.before(1);
      tr.setSelection(Selection.near(tr.doc.resolve(start)));
      return true;
    })
    .scrollIntoView()
    .run();
}

const LINE = { type: 'paragraph' };

/** A note around what is chosen, or an empty one where a note cannot go around it. */
export function putNote(editor: Editor): void {
  leaveBox(editor);
  if (!editor.chain().focus().wrapIn('note').run()) {
    putBox(editor, { type: 'note', content: [LINE] });
  }
}

const FOLD = {
  type: 'details',
  content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [LINE] }],
};

/** The same for a fold-out, whose title is what to write first. */
export function putFold(editor: Editor): void {
  leaveBox(editor);
  const { $from, $to } = editor.state.selection;
  const isWhole = $from.blockRange($to)?.depth === 0;
  if (!isWhole || !editor.chain().focus().setDetails().run()) {
    putBox(editor, FOLD);
  }
}

export interface TableSize {
  columns: number;
  rows: number;
}

const rowOf = (type: 'tableHeader' | 'tableCell', columns: number) => ({
  type: 'tableRow',
  content: Array.from({ length: columns }, () => ({ type, content: [LINE] })),
});

/** A table with a row of headings. */
export function putTable(editor: Editor, { columns, rows }: TableSize): void {
  leaveBox(editor);
  const content = Array.from({ length: rows }, (_, row) =>
    rowOf(row === 0 ? 'tableHeader' : 'tableCell', columns),
  );
  putBox(editor, { type: 'table', content });
}
