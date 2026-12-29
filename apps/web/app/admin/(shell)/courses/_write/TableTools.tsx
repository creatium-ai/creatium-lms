'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '@open-lms/contracts';
import { useState, type JSX } from 'react';
import { TABLE_TOOLS_ID, tableSize } from './boxes';
import { CellColors, TableBar } from './node-styles';
import { Swatches } from './Swatches';
import { canRemove, canSort, sortRows, widenColumn } from './table-edit';
import { Tool } from './Tool';
import { colorOf } from './word-marks';
import { WRITE_COPY as C } from './write-copy';

const read = ({ editor }: { editor: Editor }) => ({
  ...tableSize(editor.state.selection),
  canMerge: editor.can().mergeCells() || editor.can().splitCell(),
  canSort: canSort(editor),
  remove: canRemove(editor),
  color: colorOf(
    editor.getAttributes(editor.isActive('tableHeader') ? 'tableHeader' : 'tableCell').color,
  ),
});
type Now = ReturnType<typeof read>;

/** Both menus use the same limits and last-row behavior as the table bar. */
export function tableActions(editor: Editor, { rows, columns, remove } = read({ editor })) {
  const go = () => editor.chain().focus();
  const removeRow = () => (rows > 1 ? go().deleteRow().run() : go().deleteTable().run());
  const removeColumn = () => (columns > 1 ? go().deleteColumn().run() : go().deleteTable().run());
  return [
    { name: 'addRow', disabled: rows >= MAX_TABLE_ROWS, onClick: () => go().addRowAfter().run() },
    {
      name: 'addColumn',
      disabled: columns >= MAX_TABLE_COLUMNS,
      onClick: () => go().addColumnAfter().run(),
    },
    { name: 'removeRow', disabled: !remove.row, onClick: removeRow },
    { name: 'removeColumn', disabled: !remove.column, onClick: removeColumn },
    { name: 'removeTable', disabled: false, onClick: () => go().deleteTable().run() },
  ] as const;
}

function ColumnTools({ editor, now }: { editor: Editor; now: Now }): JSX.Element {
  return (
    <>
      <Tool name="narrower" onClick={() => widenColumn(editor, -1)} />
      <Tool name="wider" onClick={() => widenColumn(editor, 1)} />
      <Tool name="sortUp" disabled={!now.canSort} onClick={() => sortRows(editor, 1)} />
      <Tool name="sortDown" disabled={!now.canSort} onClick={() => sortRows(editor, -1)} />
      <Tool
        name="merge"
        disabled={!now.canMerge}
        onClick={() => editor.chain().focus().mergeOrSplit().run()}
      />
    </>
  );
}

/** Under the table with the cursor: what can be done with it. */
export function TableTools({ editor, top }: { editor: Editor; top: number }): JSX.Element {
  const now = useEditorState({ editor, selector: read });
  const [isColoring, setColoring] = useState(false);
  return (
    <TableBar
      id={TABLE_TOOLS_ID}
      role="toolbar"
      aria-label={C.tableTools}
      style={{ top }}
      onKeyDown={(event) => (event.key === 'Escape' ? editor.commands.focus() : undefined)}
    >
      {tableActions(editor, now).map((action) => (
        <Tool key={action.name} {...action} />
      ))}
      <ColumnTools editor={editor} now={now} />
      <Tool
        name="cellColor"
        isOn={isColoring || now.color !== null}
        onClick={() => setColoring(!isColoring)}
      />
      {isColoring ? (
        <CellColors data-coloring role="group" aria-label={C.cellColor}>
          <Swatches
            kind="highlight"
            now={now.color}
            choose={(color) => editor.commands.setCellAttribute('color', color)}
          />
        </CellColors>
      ) : null}
    </TableBar>
  );
}
