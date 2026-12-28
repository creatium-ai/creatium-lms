import {
  SPREADSHEET_COLUMNS,
  SPREADSHEET_LIMITS,
  type SpreadsheetColumn,
} from '@open-lms/contracts';
import { readTable, type Columns } from '../people/import/columns.js';
import { decodeFile, type Encoding } from '../people/import/decode.js';
import { fileFault } from '../people/import/fault.js';

const COLUMNS: Columns<SpreadsheetColumn> = {
  knownAs: new Map([
    ...SPREADSHEET_COLUMNS.map((column) => [column, column] as const),
    ['course title', 'course'],
    ['module title', 'module'],
    ['lesson title', 'lesson'],
    ['type', 'kind'],
    ['url', 'address'],
    ['link', 'address'],
  ]),
  needed: ['course', 'lesson', 'address'],
};

/** One lesson of the file, with its cells as typed. */
export interface LessonLine {
  line: number;
  cells: Record<SpreadsheetColumn, string>;
  /** More cells than the first line names: nobody can say which of them is which. */
  extra: boolean;
}

export interface LessonFile {
  encoding: Encoding;
  ignoredColumns: string[];
  lines: LessonLine[];
}

/** Reads the whole file, or throws what is wrong with it as a whole. */
export function readLines(bytes: Buffer): LessonFile {
  const { text, encoding } = decodeFile(bytes);
  const { places, width, ignored, records } = readTable(text, COLUMNS);
  const lines: LessonLine[] = [];
  for (const { line, cells } of records) {
    if (lines.length === SPREADSHEET_LIMITS.lines) {
      throw fileFault('file.lines', `A file can hold at most ${SPREADSHEET_LIMITS.lines} lessons`);
    }
    const typed = SPREADSHEET_COLUMNS.map((column) => [
      column,
      cells[places.get(column) ?? -1]?.trim() ?? '',
    ]);
    const extra = cells.slice(width).some((more) => more.trim() !== '');
    lines.push({ line, cells: Object.fromEntries(typed) as LessonLine['cells'], extra });
  }
  if (lines.length === 0) {
    throw fileFault('file.empty', 'The file names its columns but no lessons');
  }
  return { encoding, ignoredColumns: ignored, lines };
}
