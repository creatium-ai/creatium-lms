import type { Editor, JSONContent } from '@tiptap/core';
import { NodeSelection, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';

/**
 * The editor leaves a new block chosen, and what is typed or added next then takes its place. So the
 * cursor goes to the line below it, which is made when there is none.
 */
function writeBelow(tr: Transaction): void {
  if (!(tr.selection instanceof NodeSelection)) {
    return;
  }
  const below = tr.selection.to;
  const next = tr.doc.resolve(below).nodeAfter;
  if (next && !next.isAtom) {
    tr.setSelection(Selection.near(tr.doc.resolve(below)));
    return;
  }
  tr.insert(below, tr.doc.type.schema.node('paragraph'));
  tr.setSelection(TextSelection.create(tr.doc, below + 1));
}

/** Puts a picture or a video after what is chosen, and never in its place. */
export function putBlock(editor: Editor, block: JSONContent, { focus = true } = {}): void {
  const chain = editor.chain();
  if (focus) {
    chain.focus();
  }
  chain
    .insertContentAt(editor.state.selection.to, block)
    .command(({ tr }) => {
      writeBelow(tr);
      return true;
    })
    .scrollIntoView()
    .run();
}
