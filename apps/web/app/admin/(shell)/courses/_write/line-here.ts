import { Extension } from '@tiptap/core';
import { Plugin, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const SLASH = /^\/(\p{L}*)$/u;

export interface LineHere {
  /** Where the block with the cursor starts. */
  at: number;
  /** Nothing is written on this line yet, or only a slash. */
  isOpen: boolean;
  /** What is typed after a slash on a line of its own, or null without one. */
  typed: string | null;
}

/** The line of the page that is being written on. In a list or another block nothing is added. */
export function lineHere({ selection }: EditorState): LineHere {
  const { $from, empty } = selection;
  const at = $from.depth > 0 ? $from.before(1) : selection.from;
  const { parent } = $from;
  if (!empty || $from.depth !== 1 || parent.type.name !== 'paragraph') {
    return { at, isOpen: false, typed: null };
  }
  const typed = SLASH.exec(parent.textContent)?.[1] ?? null;
  return { at, isOpen: parent.childCount === 0 || typed !== null, typed };
}

/** Marks that line, so that a phone can make room on it for the button. */
export const LineMark = Extension.create({
  name: 'lineMark',
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        decorations: (state) => {
          const { at, isOpen } = lineHere(state);
          const node = isOpen ? state.doc.nodeAt(at) : null;
          return node
            ? DecorationSet.create(state.doc, [
                Decoration.node(at, at + node.nodeSize, { class: 'is-here' }),
              ])
            : null;
        },
      },
    }),
  ],
});
