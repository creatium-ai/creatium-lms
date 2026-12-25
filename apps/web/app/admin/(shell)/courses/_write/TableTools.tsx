'use client';

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from '@open-lms/contracts';
import type { JSX } from 'react';
import { TABLE_TOOLS_ID, tableSize } from './boxes';
import { TableBar } from './node-styles';
import { Tool } from './Toolbar';
import { WRITE_COPY as C } from './write-copy';

const read = ({ editor }: { editor: Editor }) => tableSize(editor.state.selection);

/** Under the table with the cursor: more or fewer rows and columns, or no table. */
export function TableTools({ editor, top }: { editor: Editor; top: number }): JSX.Element {
  const { rows, columns } = useEditorState({ editor, selector: read });
  const go = () => editor.chain().focus();
  const removeRow = () => (rows > 1 ? go().deleteRow().run() : go().deleteTable().run());
  const removeColumn = () => (columns > 1 ? go().deleteColumn().run() : go().deleteTable().run());
  return (
    <TableBar
      id={TABLE_TOOLS_ID}
      role="toolbar"
      aria-label={C.tableTools}
      style={{ top }}
      onKeyDown={(event) => (event.key === 'Escape' ? editor.commands.focus() : undefined)}
    >
      <Tool
        name="addRow"
        disabled={rows >= MAX_TABLE_ROWS}
        onClick={() => go().addRowAfter().run()}
      />
      <Tool
        name="addColumn"
        disabled={columns >= MAX_TABLE_COLUMNS}
        onClick={() => go().addColumnAfter().run()}
      />
      <Tool name="removeRow" onClick={removeRow} />
      <Tool name="removeColumn" onClick={removeColumn} />
      <Tool name="removeTable" onClick={() => go().deleteTable().run()} />
    </TableBar>
  );
}
