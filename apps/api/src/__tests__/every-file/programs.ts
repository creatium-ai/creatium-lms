type Rows = readonly (readonly string[])[];

const NEEDS_QUOTES = /[",;\t\r\n]/;
const quoted = (cell: string): string => `"${cell.replaceAll('"', '""')}"`;
const whereNeeded = (cell: string): string => (NEEDS_QUOTES.test(cell) ? quoted(cell) : cell);

const text = (rows: Rows, separator: string, lineEnd: string, write = whereNeeded): string =>
  rows.map((cells) => cells.map(write).join(separator) + lineEnd).join('');
const utf16 = (file: string): Buffer => Buffer.from(`\ufeff${file}`, 'utf16le');

/** The same rows as a file, the way each program saves one. */
export const PROGRAMS: Record<string, (rows: Rows) => Buffer> = {
  'the LMS itself': (rows) => Buffer.from(`\ufeff${text(rows, ',', '\r\n', quoted)}`),
  'Excel, as CSV UTF-8': (rows) => Buffer.from(`\ufeff${text(rows, ',', '\r\n')}`),
  'Excel where a comma is in numbers': (rows) => Buffer.from(`\ufeff${text(rows, ';', '\r\n')}`),
  'Excel, as Unicode text': (rows) => utf16(text(rows, '\t', '\r\n')),
  'a sheet on the web': (rows) => Buffer.from(text(rows, ',', '\n')),
  'a program that names its separator': (rows) =>
    Buffer.from(`\ufeffsep=;\r\n${text(rows, ';', '\r\n')}`),
  'an old program with one sign at a line end': (rows) => Buffer.from(text(rows, ',', '\r')),
};
