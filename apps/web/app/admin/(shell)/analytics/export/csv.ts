import { spreadsheetText } from '@open-lms/contracts';

/** A cell: words, a count, or nothing. */
export type Cell = string | number | null;

function cellText(cell: Cell): string {
  if (cell === null) {
    return '';
  }
  if (typeof cell === 'number') {
    return String(cell);
  }
  // The quotes keep commas and line breaks inside the cell.
  return `"${spreadsheetText(cell).replaceAll('"', '""')}"`;
}

// Without this mark Excel reads the file as an old code page and breaks every accent.
const UTF8_MARK = '\uFEFF';

/** The rows as a CSV file that a spreadsheet opens as plain text and numbers. */
export const toCsv = (rows: readonly (readonly Cell[])[]): string =>
  `${UTF8_MARK}${rows.map((row) => `${row.map(cellText).join(',')}\r\n`).join('')}`;
