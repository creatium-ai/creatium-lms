import type { Editor } from '@tiptap/core';
import { DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { MAX_TABLE_ROWS } from '@open-lms/contracts';
import { TableMap } from '@tiptap/pm/tables';
import { Fold } from './fold';
import { MIN_COLUMN_WIDTH } from './table-edit';
import { attributesOf, colorOf } from './word-marks';

export const TABLE_TOOLS_ID = 'table-tools';

/** How many rows and columns the table with the cursor has. */
export function tableSize({ $from }: Editor['state']['selection']): {
  rows: number;
  columns: number;
} {
  const table = $from.depth > 0 ? $from.node(1) : null;
  if (table?.type.name !== 'table') {
    return { rows: 0, columns: 0 };
  }
  const { height, width } = TableMap.get(table);
  return { rows: height, columns: width };
}

/** The color of a cell, said the way the color of words is. */
const cellColor = {
  color: {
    default: null,
    parseHTML: ({ dataset }: HTMLElement) =>
      dataset['cell'] ? colorOf(dataset['pageColor']) : null,
    renderHTML: ({ color }: Record<string, unknown>) => attributesOf('cell', color),
  },
};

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
}).configure({ renderWrapper: true, resizable: true, cellMinWidth: MIN_COLUMN_WIDTH });

/** A table of lines. */
export const TABLE_PARTS = [
  PageTableNode,
  TableRow,
  TableHeader.extend({
    content: 'paragraph+',
    addAttributes() {
      return { ...this.parent?.(), ...cellColor };
    },
  }),
  TableCell.extend({
    content: 'paragraph+',
    addAttributes() {
      return { ...this.parent?.(), ...cellColor };
    },
  }),
];

/** A section that opens at a press. */
export const FOLD_PARTS = [
  Fold,
  DetailsSummary.extend({ marks: '' }),
  DetailsContent.extend({ content: '(paragraph | bulletList | orderedList | taskList)+' }),
];
