import { spreadsheetText } from '@open-lms/contracts';
import { type Response } from 'express';

export const CSV_TYPE = 'text/csv';

// Tells Excel the file is UTF-8, so names keep their accents.
const BYTE_ORDER_MARK = '\uFEFF';
const LINE_END = '\r\n';

/** One quoted cell, that no spreadsheet runs. */
export const csvCell = (value: string | null): string =>
  `"${spreadsheetText(value ?? '').replaceAll('"', '""')}"`;

export type CsvRow = readonly (string | null)[];

/** A CSV file with its header line, as RFC 4180 has it. */
export const toCsv = (header: CsvRow, rows: readonly CsvRow[]): string =>
  BYTE_ORDER_MARK + [header, ...rows].map((row) => row.map(csvCell).join(',') + LINE_END).join('');

/** Sends a CSV text as a file to save. */
export function sendCsv(res: Response, name: string, csv: string): void {
  res.attachment(name).type(`${CSV_TYPE}; charset=utf-8`).send(csv);
}
