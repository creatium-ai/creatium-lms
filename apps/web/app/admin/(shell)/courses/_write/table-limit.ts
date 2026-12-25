import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '@open-lms/contracts';

function tooLarge(doc: Node): boolean {
  let over = false;
  doc.descendants((node) => {
    if (node.type.name !== 'table') {
      return !over && !node.isTextblock;
    }
    if (node.childCount > MAX_TABLE_ROWS) {
      over = true;
      return false;
    }
    node.forEach((row) => {
      let width = 0;
      row.forEach((cell) => (width += Number(cell.attrs.colspan) || 1));
      over ||= width > MAX_TABLE_COLUMNS;
    });
    return false;
  });
  return over;
}

/** Check the resulting table, since a paste can start partway across an existing row. */
export function tableLimit(warn: () => void) {
  return Extension.create({
    name: 'tableLimit',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          filterTransaction(transaction) {
            if (transaction.docChanged && tooLarge(transaction.doc)) {
              warn();
              return false;
            }
            return true;
          },
        }),
      ];
    },
  });
}
