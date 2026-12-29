import type { Editor } from '@tiptap/core';
import type { Mark, Node } from '@tiptap/pm/model';
import { AllSelection, TextSelection, type Selection, type Transaction } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { FORMAT_MARKS } from '../WordTools';

export interface Roller {
  marks: readonly Mark[];
  line: Pick<Node, 'type' | 'attrs'> | null;
  repeat: boolean;
}

const formatting = (mark: Mark) => FORMAT_MARKS.some((name) => name === mark.type.name);

function chosenLine(selection: Selection) {
  const { $from, $to } = selection;
  const { type, attrs } = $from.parent;
  if (selection.empty) {
    return type.name === 'heading' ? { type, attrs } : null;
  }
  if (
    !$from.sameParent($to) ||
    $from.parentOffset !== 0 ||
    $to.parentOffset !== $from.parent.content.size
  ) {
    return null;
  }
  return ['heading', 'paragraph'].includes(type.name) ? { type, attrs } : null;
}

function chosenMarks(selection: Selection) {
  if (selection.empty) {
    return selection.$head.marks();
  }
  let first: readonly Mark[] | undefined;
  selection.content().content.descendants((node) => {
    if (node.isText) {
      first ??= node.marks;
    }
    return !first;
  });
  return first ?? [];
}

export function sample(editor: Editor, repeat: boolean): Roller {
  const { storedMarks, selection } = editor.state;
  const marks = (storedMarks ?? chosenMarks(selection)).filter(formatting);
  return { marks, line: chosenLine(selection), repeat };
}

function paintWords(tr: Transaction, from: number, to: number, marks: readonly Mark[]) {
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isInline) {
      return;
    }
    const start = Math.max(pos, from);
    const end = Math.min(pos + node.nodeSize, to);
    for (const mark of node.marks.filter(formatting)) {
      tr.removeMark(start, end, mark);
    }
    // Code excludes other marks. Never let it evict a link.
    for (const mark of marks) {
      if (!node.marks.some((other) => !formatting(other) && mark.type.excludes(other.type))) {
        tr.addMark(start, end, mark);
      }
    }
  });
}

export function paint(editor: Editor, { marks, line }: Roller): boolean {
  const { selection, tr } = editor.state;
  if (
    !editor.isEditable ||
    selection.empty ||
    !(
      selection instanceof TextSelection ||
      selection instanceof AllSelection ||
      selection instanceof CellSelection
    )
  ) {
    return false;
  }
  for (const { $from, $to } of selection.ranges) {
    paintWords(tr, $from.pos, $to.pos, marks);
    if (line) {
      tr.setBlockType($from.pos, $to.pos, line.type, line.attrs);
    }
  }
  editor.view.dispatch(tr);
  return true;
}
