/*
 * What a spreadsheet makes of a CSV file. Written from RFC 4180 and not from the code that writes
 * the files, so that both cannot be wrong in the same way.
 */

/** The cells of a file, each as text. `separator` is what the program takes for the comma. */
export function cellsOf(file: string, separator = ','): string[][] {
  const text = file.replace(/^\ufeff/, '');
  const inQuotes = '"((?:[^"]|"")*)"';
  const cell = new RegExp(
    `(?:${inQuotes})?([^${separator}\\r\\n]*)(${separator}|\\r?\\n|\\r|$)`,
    'y',
  );
  const rows: string[][] = [[]];
  while (cell.lastIndex < text.length) {
    const [, quoted = '', rest, end] = cell.exec(text) as RegExpExecArray;
    rows.at(-1)?.push(quoted.replaceAll('""', '"') + rest);
    if (end !== separator && cell.lastIndex < text.length) {
      rows.push([]);
    }
  }
  return rows;
}

/** The rows under the first line, each by the names in that line. */
export function rowsIn(file: string): Record<string, string>[] {
  const [head, ...rows] = cellsOf(file);
  return rows.map((cells) => Object.fromEntries(head.map((name, at) => [name, cells[at]])));
}

const SEPARATORS = [',', ';', '\t'];
const RUNS = /^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/;

/** The cells that a spreadsheet would run, whichever separator it is set to. */
export const formulasIn = (file: string): string[] =>
  SEPARATORS.flatMap((separator) => cellsOf(file, separator).flat()).filter((cell) =>
    RUNS.test(cell),
  );

// The docs say that such text starts with an apostrophe. Where it could begin a cell, so does it.
const APOSTROPHE = /(^|[;,"\t\r\n])(\s*)'(?=[=+\-@\uff1d\uff0b\uff0d\uff20])/g;
/** What was typed, without the apostrophes that keep a cell from running. */
export const typedIn = (cell: string): string => cell.replaceAll(APOSTROPHE, '$1$2');
