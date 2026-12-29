import type { Editor } from '@tiptap/core';
import { Details } from '@tiptap/extension-details';
import { TextSelection } from '@tiptap/pm/state';
import { WRITE_COPY as C } from './write-copy';

/** From the title of an open fold-out to its first line, when that line is still empty. */
function toFirstLine(editor: Editor): boolean {
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.parent.type.name !== 'detailsSummary') {
    return false;
  }
  const box = editor.view.nodeDOM($from.before(-1));
  const line = $from.node(-1).lastChild?.firstChild;
  const isOpen = box instanceof HTMLElement && box.classList.contains('is-open');
  if (!isOpen || line?.type.name !== 'paragraph' || line.content.size > 0) {
    return false;
  }
  return editor.commands.command(({ tr }) => {
    // Out of the title, then into the part under it, then into its line.
    tr.setSelection(TextSelection.create(tr.doc, $from.after() + 2)).scrollIntoView();
    return true;
  });
}

/** A section that opens at a press. While it is written it starts open, so its words can be seen. */
export const Fold = Details.extend({
  addNodeView() {
    const draw = this.parent?.();
    if (!draw) {
      return null;
    }
    return (props) => {
      const attrs = { ...props.node.attrs, open: true };
      return draw({ ...props, node: Object.create(props.node, { attrs: { value: attrs } }) });
    };
  },
  addKeyboardShortcuts() {
    const keys = this.parent?.() ?? {};
    return {
      ...keys,
      Enter: (props) => toFirstLine(props.editor) || (keys.Enter?.(props) ?? false),
    };
  },
}).configure({
  renderToggleButton: ({ element, isOpen }) => {
    element.setAttribute('aria-label', isOpen ? C.foldClose : C.foldOpen);
    element.setAttribute('aria-expanded', String(isOpen));
  },
});
