import { MAX_COLUMN_WIDTH } from '@open-lms/contracts';
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';
import { isInTable, selectedRect } from '@tiptap/pm/tables';

export const MIN_COLUMN_WIDTH = 64;
const STEP = 32;
/** Where the page has no layout to measure. */
const USUAL_WIDTH = 160;

const hasMerged = (table: Node): boolean => {
  let isMerged = false;
  table.descendants(({ attrs, type }) => {
    isMerged ||= Number(attrs['colspan']) > 1 || Number(attrs['rowspan']) > 1;
    return type.name === 'tableRow';
  });
  return isMerged;
};

/** Rows with a merged cell cannot change places. */
export const canSort = ({ state }: Editor): boolean =>
  isInTable(state) && !hasMerged(selectedRect(state).table);

const isHead = (row: Node): boolean => {
  const cells = row.children;
  return cells.length > 0 && cells.every(({ type }) => type.name === 'tableHeader');
};

// Keep comma grouping in 1,200 and 1,200%. A leading zero or a spaced percent
// sign suggests decimal-comma formatting instead (0,125 or 3,125 %).
const FRACTION = /^[+-]?0,\d+$/;
const SPACED_PERCENT = /^[+-]?\d+,\d+\s+%$/;
const DECIMAL_COMMA = /^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/;
const NUMERAL = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/;

/** Sort the printed amount, without currency conversion or rescaling percentages. */
function valueOfCell(text: string): number {
  const signed = text.replace('−', '-');
  const amount = /[%\p{Sc}]$/u.test(signed)
    ? signed.replace(/[%\p{Sc}]$/u, '').trimEnd()
    : signed.replace(/^([+-])\p{Sc}\s*(?=[\d.])|^\p{Sc}\s*/u, '$1');
  if (DECIMAL_COMMA.test(amount) || FRACTION.test(amount) || SPACED_PERCENT.test(signed)) {
    return Number(amount.replaceAll('.', '').replace(',', '.'));
  }
  return NUMERAL.test(amount) ? Number(amount.replaceAll(',', '')) : NaN;
}

/** Removing a selection spanning the whole table is a separate button. */
export function canRemove({ state }: Editor) {
  if (!isInTable(state)) {
    return { row: false, column: false };
  }
  const { top, bottom, left, right, map } = selectedRect(state);
  return {
    row: map.height === 1 || bottom - top < map.height,
    column: map.width === 1 || right - left < map.width,
  };
}

/** What is said where the reader reads, with numbers as numbers. Empty ones come last. */
function inOrder(column: number, way: 1 | -1) {
  const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const said = (row: Node): string => row.maybeChild(column)?.textContent.trim() ?? '';
  return (one: Node, other: Node): number => {
    const [a, b] = [said(one), said(other)];
    if (!a || !b) {
      return Number(!a) - Number(!b);
    }
    const x = valueOfCell(a);
    const y = valueOfCell(b);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return way * (x - y);
    }
    const group = Number(Number.isFinite(y)) - Number(Number.isFinite(x));
    return way * (group || compare(a, b));
  };
}

/** Puts the rows in the order of the column with the cursor. A row of headings stays on top. */
export function sortRows(editor: Editor, way: 1 | -1): void {
  editor
    .chain()
    .focus()
    .command(({ state, tr }) => {
      const { table, tableStart, left } = selectedRect(state);
      const rows = [...table.children];
      const head = rows[0] && isHead(rows[0]) ? rows.splice(0, 1) : [];
      const sorted = [...head, ...rows.sort(inOrder(left, way))];
      // Without headings, the new first row may have different cell sizes.
      const first = sorted[0];
      if (!first) {
        return false;
      }
      tr.replaceWith(tableStart, tableStart + table.content.size, sorted);
      const at = first.children
        .slice(0, left)
        .reduce((pos, cell) => pos + cell.nodeSize, tableStart + 1);
      tr.setSelection(Selection.near(tr.doc.resolve(at + 1)));
      return true;
    })
    .run();
}

/** Makes the columns that are chosen wider or narrower, in every row. */
export function widenColumn(editor: Editor, way: 1 | -1): void {
  const { map, table, tableStart, left, right } = selectedRect(editor.state);
  const measured = (at: number, colspan: number): number => {
    const cell = editor.view.nodeDOM(tableStart + at);
    const width = cell instanceof HTMLElement ? cell.offsetWidth / colspan : 0;
    return Math.round(width) || USUAL_WIDTH;
  };
  const { tr } = editor.state;
  for (const at of new Set(map.map)) {
    const { attrs } = table.nodeAt(at) ?? {};
    const colspan = Number(attrs?.['colspan'] ?? 1);
    const widths: number[] = attrs?.['colwidth'] ?? Array<number>(colspan).fill(0);
    const first = map.colCount(at);
    const next = widths.map((width, place) => {
      const isChosen = first + place >= left && first + place < right;
      const wide = (width || measured(at, colspan)) + way * STEP;
      return isChosen ? Math.min(Math.max(wide, MIN_COLUMN_WIDTH), MAX_COLUMN_WIDTH) : width;
    });
    tr.setNodeAttribute(tableStart + at, 'colwidth', next.some((width) => width > 0) ? next : null);
  }
  editor.view.dispatch(tr);
  editor.commands.focus();
}
