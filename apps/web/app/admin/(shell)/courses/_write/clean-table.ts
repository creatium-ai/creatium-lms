import {
  MAX_COLUMN_WIDTH,
  columnsOf,
  isEven,
  type CellLook,
  type PageCell,
  type PageParagraph,
  type PageTable,
} from '@open-lms/contracts';
import type { EditorNode } from './clean-doc';
import { colorOf } from './word-marks';

type LineOf = (node: EditorNode) => PageParagraph;

const spanOf = (value: unknown): number => (typeof value === 'number' ? Math.max(1, value) : 1);

/** One width for each column of the cell, or none at all. */
function widthsOf(value: unknown, colspan: number): number[] | null {
  const widths = Array.isArray(value)
    ? value.map((one) => Math.min(MAX_COLUMN_WIDTH, Math.max(0, Math.round(Number(one) || 0))))
    : [];
  return widths.length === colspan && widths.some((width) => width > 0) ? widths : null;
}

function lookOf(attrs: Record<string, unknown> = {}): CellLook {
  const colspan = spanOf(attrs.colspan);
  const rowspan = spanOf(attrs.rowspan);
  const colwidth = widthsOf(attrs.colwidth, colspan);
  const color = colorOf(attrs.color);
  return {
    ...(colspan > 1 && { colspan }),
    ...(rowspan > 1 && { rowspan }),
    ...(colwidth && { colwidth }),
    ...(color && { color }),
  };
}

function cellOf({ type, attrs, content }: EditorNode, lineOf: LineOf): PageCell {
  const look = lookOf(attrs);
  return {
    type: type === 'tableHeader' ? 'tableHeader' : 'tableCell',
    ...(Object.keys(look).length > 0 && { attrs: look }),
    content: content?.length ? content.map(lineOf) : [{ type: 'paragraph' }],
  };
}

const emptyLike = ({ type }: PageCell): PageCell => ({ type, content: [{ type: 'paragraph' }] });

/** Every cell in one place, and every row as long as the others. No words are lost. */
function evened({ content }: PageTable): PageTable[] {
  const rows = content
    .map((row) =>
      row.content.flatMap((cell) => [
        { type: cell.type, content: cell.content },
        ...Array.from({ length: (cell.attrs?.colspan ?? 1) - 1 }, () => emptyLike(cell)),
      ]),
    )
    .filter((cells) => cells.length > 0);
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  const full = rows.map((cells) => {
    const last = cells.at(-1);
    const missing = last ? Array.from({ length: width - cells.length }, () => emptyLike(last)) : [];
    return { type: 'tableRow' as const, content: [...cells, ...missing] };
  });
  return full.length > 0 ? [{ type: 'table', content: full }] : [];
}

/** A table as the editor has it, or an even one of the same words where it has holes. */
export function tableOf({ content = [] }: EditorNode, lineOf: LineOf): PageTable[] {
  const table: PageTable = {
    type: 'table',
    content: content.map((row) => ({
      type: 'tableRow',
      content: (row.content ?? []).map((cell) => cellOf(cell, lineOf)),
    })),
  };
  return columnsOf(table) > 0 && isEven(table) ? [table] : evened(table);
}
