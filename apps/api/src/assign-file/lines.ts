import {
  ASSIGN_FILE_COLUMNS,
  ASSIGN_FILE_LIMITS,
  textOfCell,
  type AssignFileColumn,
} from '@open-lms/contracts';
import { readTable, type Columns, type Table } from '../people/import/columns.js';
import { decodeFile, type Encoding } from '../people/import/decode.js';
import { fileFault } from '../people/import/fault.js';

const COLUMNS: Columns<AssignFileColumn> = {
  knownAs: new Map([
    ['email', 'email'],
    ['e mail', 'email'],
    ['email address', 'email'],
    ['e mail address', 'email'],
    ['course', 'course'],
    ['course title', 'course'],
    ['course name', 'course'],
    ['due', 'due'],
    ['due date', 'due'],
    ['ends', 'ends'],
    ['access ends', 'ends'],
    ['access end', 'ends'],
    ['access end date', 'ends'],
  ]),
  // Beside an email or a title they can be the numbers of another system.
  otherwise: new Map([
    ['user name', 'email'],
    ['username', 'email'],
    ['course id', 'course'],
  ]),
  needed: ['email', 'course'],
};

/** One person and one course, with the cells as typed. */
export interface TypedLine<Column extends string> {
  line: number;
  typed: Record<Column, string>;
  /** More cells than the first line names: nobody can say which of them is which. */
  extra: boolean;
  /** The course and all cells after it. None for a course in quotes, which is whole. */
  fromCourse: readonly string[];
}
export type AssignLine = TypedLine<AssignFileColumn>;

export interface AssignFile {
  encoding: Encoding;
  separator: string;
  ignoredColumns: string[];
  lines: AssignLine[];
}

/** The lines under the first one, with the cells of these columns. */
export function typedLines<Column extends string>(
  { places, width, records }: Table<Column>,
  columns: readonly Column[],
  course: NoInfer<Column>,
): TypedLine<Column>[] {
  const lines: TypedLine<Column>[] = [];
  const coursePlace = places.get(course) ?? 0;
  for (const { line, cells: written, quoted } of records) {
    if (lines.length === ASSIGN_FILE_LIMITS.lines) {
      throw fileFault('file.lines', `A file can hold at most ${ASSIGN_FILE_LIMITS.lines} lines`);
    }
    const cells = written.map(textOfCell);
    const typed = columns.map((column) => [column, cells[places.get(column) ?? -1]?.trim() ?? '']);
    const extra = cells.slice(width).some((more) => more.trim() !== '');
    const fromCourse = quoted.includes(coursePlace) ? [] : cells.slice(coursePlace);
    lines.push({
      ...{ line, typed: Object.fromEntries(typed) as Record<Column, string>, extra, fromCourse },
    });
  }
  return lines;
}

/** Reads the whole file, or throws what is wrong with it as a whole. Nothing is looked up. */
export function readFile(bytes: Buffer): AssignFile {
  const { text, encoding } = decodeFile(bytes);
  const table = readTable(text, COLUMNS);
  const lines = typedLines(table, ASSIGN_FILE_COLUMNS, 'course');
  if (lines.length === 0) {
    throw fileFault('file.empty', 'The file names its columns but nobody to assign a course to');
  }
  return { encoding, separator: table.separator, ignoredColumns: table.ignored, lines };
}
