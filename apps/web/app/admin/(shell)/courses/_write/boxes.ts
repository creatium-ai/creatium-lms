import type { Editor } from '@tiptap/core';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { MAX_TABLE_ROWS } from '@open-lms/contracts';
import { WRITE_COPY as C } from './write-copy';

export const TABLE_TOOLS_ID = 'table-tools';

/** How many rows and columns the table with the cursor has. */
export function tableSize({ $from }: Editor['state']['selection']): {
  rows: number;
  columns: number;
} {
  const table = $from.depth > 0 ? $from.node(1) : null;
  return table?.type.name === 'table'
    ? { rows: table.childCount, columns: table.firstChild?.childCount ?? 0 }
    : { rows: 0, columns: 0 };
}

const PageTableNode = Table.extend({
  addKeyboardShortcuts() {
    const { Tab: _, ...keys } = this.parent?.() ?? {};
    return {
      ...keys,
      // As in the original, but the last cell gives no more rows than a page takes.
      Tab: ({ editor }) =>
        editor.commands.goToNextCell() ||
        (editor.isActive('table') &&
          (tableSize(editor.state.selection).rows >= MAX_TABLE_ROWS ||
            editor.chain().addRowAfter().goToNextCell().run())),
      // Tab goes from cell to cell, so this is the way to the tools under the table.
      Escape: ({ editor }) => {
        const tool = editor.isActive('table')
          ? document.querySelector<HTMLElement>(`#${TABLE_TOOLS_ID} button:enabled`)
          : null;
        tool?.focus();
        return tool !== null;
      },
    };
  },
}).configure({ renderWrapper: true });

/** A table of lines, and a section that opens at a press. */
export const BOXES = [
  PageTableNode,
  TableRow,
  TableHeader.extend({ content: 'paragraph+' }),
  TableCell.extend({ content: 'paragraph+' }),
  Details.configure({
    renderToggleButton: ({ element, isOpen }) => {
      element.setAttribute('aria-label', isOpen ? C.foldClose : C.foldOpen);
      element.setAttribute('aria-expanded', String(isOpen));
    },
  }),
  DetailsSummary.extend({ marks: '' }),
  DetailsContent.extend({ content: '(paragraph | bulletList | orderedList)+' }),
];
