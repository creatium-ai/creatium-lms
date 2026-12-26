import { z } from 'zod';
import type { PageParagraph, Paragraph } from './page-lines.js';
import { PageColor } from './page-marks.js';

export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_COLUMNS = 12;
/** In pixels, for a column its author gave a width. */
export const MAX_COLUMN_WIDTH = 1200;

/** What a cell can say: how many places it takes, how wide those are, and what color it has. */
export interface CellLook {
  colspan?: number;
  rowspan?: number;
  /** One for each column it is in. 0 for a column that takes what is left. */
  colwidth?: number[];
  color?: PageColor;
}
export interface PageCell {
  type: 'tableHeader' | 'tableCell';
  attrs?: CellLook;
  content: PageParagraph[];
}
/** It holds lines only, so no table is in a table. */
export interface PageTable {
  type: 'table';
  content: { type: 'tableRow'; content: PageCell[] }[];
}

export const columnsOf = ({ content }: PageTable): number =>
  (content[0]?.content ?? []).reduce((sum, { attrs }) => sum + (attrs?.colspan ?? 1), 0);

const hasItsWidths = ({ attrs }: PageCell): boolean =>
  attrs?.colwidth === undefined || attrs.colwidth.length === (attrs.colspan ?? 1);

/** Whether the cells fill the table to its edges, each place once. */
export function isEven(table: PageTable): boolean {
  const { content } = table;
  const width = columnsOf(table);
  const free = content.map(() => Array.from({ length: width }, () => true));
  const take = (row: number, { attrs: { colspan = 1, rowspan = 1 } = {} }: PageCell): boolean => {
    const from = free[row]?.indexOf(true) ?? -1;
    const places = free.slice(row, row + rowspan).map((line) => line.slice(from, from + colspan));
    const fits =
      from >= 0 &&
      places.length === rowspan &&
      places.every((line) => line.length === colspan && line.every(Boolean));
    free.slice(row, row + rowspan).forEach((line) => line.fill(false, from, from + colspan));
    return fits;
  };
  const isPlaced = content.every((row, at) =>
    row.content.every((cell) => hasItsWidths(cell) && take(at, cell)),
  );
  return isPlaced && !free.some((line) => line.includes(true));
}

export function tableOf(paragraph: Paragraph) {
  const cell = z.strictObject({
    type: z.enum(['tableHeader', 'tableCell']),
    attrs: z
      .strictObject({
        colspan: z.int().min(1).max(MAX_TABLE_COLUMNS).optional(),
        rowspan: z.int().min(1).max(MAX_TABLE_ROWS).optional(),
        colwidth: z.array(z.int().min(0).max(MAX_COLUMN_WIDTH)).max(MAX_TABLE_COLUMNS).optional(),
        color: PageColor.optional(),
      })
      .optional(),
    content: z.array(paragraph).min(1),
  });
  // Where every place of a row belongs to a cell over it, the row has none of its own.
  const row = z.strictObject({
    type: z.literal('tableRow'),
    content: z.array(cell).max(MAX_TABLE_COLUMNS),
  });
  return z
    .strictObject({ type: z.literal('table'), content: z.array(row).min(1).max(MAX_TABLE_ROWS) })
    .refine((table) => columnsOf(table) >= 1 && columnsOf(table) <= MAX_TABLE_COLUMNS, {
      message: 'The table has too many columns, or none',
    })
    .refine(isEven, 'The cells do not fill the table');
}
