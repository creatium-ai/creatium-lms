'use client';

import type { Editor } from '@tiptap/core';
import { useRef, useState, type JSX, type KeyboardEvent } from 'react';
import { Told } from './find-styles';
import { putTable, type TableSize } from './put';
import { Cell, Cells } from './table-size-styles';
import { Panel, Quiet } from './write-styles';
import { WRITE_COPY as C } from './write-copy';

/** The largest that is offered. A table can grow once it is there. */
const MOST: TableSize = { columns: 8, rows: 6 };
const START: TableSize = { columns: 3, rows: 3 };
const LABEL = 'Table size';

const nameOf = ({ columns, rows }: TableSize): string =>
  `${columns} ${columns === 1 ? 'column' : 'columns'}, ${rows} ${rows === 1 ? 'row' : 'rows'}`;
const placeOf = ({ columns, rows }: TableSize): number => (rows - 1) * MOST.columns + columns - 1;

const SIZES = Array.from({ length: MOST.columns * MOST.rows }, (_, at) => ({
  columns: (at % MOST.columns) + 1,
  rows: Math.floor(at / MOST.columns) + 1,
}));

const STEPS: Readonly<Record<string, TableSize>> = {
  ArrowLeft: { columns: -1, rows: 0 },
  ArrowRight: { columns: 1, rows: 0 },
  ArrowUp: { columns: 0, rows: -1 },
  ArrowDown: { columns: 0, rows: 1 },
};
const within = (value: number, most: number): number => Math.min(Math.max(value, 1), most);

function movedBy(step: TableSize, { columns, rows }: TableSize): TableSize {
  return {
    columns: within(columns + step.columns, MOST.columns),
    rows: within(rows + step.rows, MOST.rows),
  };
}

interface TablePanelProps {
  editor: Editor;
  onClose: () => void;
}

/** The size that is pointed at, also with the arrow keys. */
function useSize(leave: () => void) {
  const cells = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(START);
  const onKey = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (step) {
      event.preventDefault();
      const next = movedBy(step, size);
      setSize(next);
      cells.current?.querySelectorAll('button')[placeOf(next)]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      leave();
    }
  };
  return { cells, size, setSize, onKey };
}

/** Asks how large a new table is, and puts it at the cursor. Its first row is for headings. */
export function TablePanel({ editor, onClose }: TablePanelProps): JSX.Element {
  const { cells, size, setSize, onKey } = useSize(() => {
    onClose();
    editor.view.focus();
  });
  const choose = (chosen: TableSize) => {
    onClose();
    putTable(editor, chosen);
  };
  return (
    <Panel as="div" role="group" aria-label={LABEL} onKeyDown={onKey}>
      <Cells ref={cells} data-columns={MOST.columns}>
        {SIZES.map((one) => (
          <Cell
            key={nameOf(one)}
            type="button"
            aria-label={nameOf(one)}
            autoFocus={placeOf(one) === placeOf(START)}
            tabIndex={placeOf(one) === placeOf(size) ? 0 : -1}
            data-in={one.columns <= size.columns && one.rows <= size.rows}
            onFocus={() => setSize(one)}
            // Enter takes the cell with the focus, so it goes along. A mouse that was there before
            // the panel opened chooses nothing.
            onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
            onClick={() => choose(one)}
          />
        ))}
      </Cells>
      <Told aria-hidden="true">{`${size.columns} × ${size.rows}`}</Told>
      <Quiet type="button" onClick={onClose}>
        {C.close}
      </Quiet>
    </Panel>
  );
}
