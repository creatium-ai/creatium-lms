import {
  ASSIGN_FILE_COLUMNS,
  ASSIGN_FILE_LIMITS,
  type AssignFileColumn,
} from '@open-lms/contracts';
import { readTable, type Columns } from '../people/import/columns.js';
import { decodeFile, type Encoding } from '../people/import/decode.js';
import { fileFault } from '../people/import/fault.js';

const COLUMNS: Columns<AssignFileColumn> = {
  knownAs: new Map([
    ['email', 'email'],
    ['e mail', 'email'],
    ['email address', 'email'],
    ['e mail address', 'email'],
    ['user name', 'email'],
    ['username', 'email'],
    ['course', 'course'],
    ['course title', 'course'],
    ['course name', 'course'],
    ['course id', 'course'],
    ['due', 'due'],
    ['due date', 'due'],
    ['access ends', 'ends'],
    ['access end', 'ends'],
    ['access end date', 'ends'],
  ]),
  needed: ['email', 'course'],
};

/** One person and one course, with the cells as typed. */
export interface AssignLine {
  line: number;
  typed: Record<AssignFileColumn, string>;
  /** More cells than the first line names: nobody can say which of them is which. */
  extra: boolean;
  /** The course and the cell after it as one title, for a comma that is not in quotes. */
  joined?: string;
}

export interface AssignFile {
  encoding: Encoding;
  ignoredColumns: string[];
  lines: AssignLine[];
}

/** Reads the whole file, or throws what is wrong with it as a whole. Nothing is looked up. */
export function readFile(bytes: Buffer): AssignFile {
  const { text, encoding } = decodeFile(bytes);
  const { places, width, ignored, records } = readTable(text, COLUMNS);
  const lines: AssignLine[] = [];
  for (const { line, cells } of records) {
    if (lines.length === ASSIGN_FILE_LIMITS.lines) {
      throw fileFault('file.lines', `A file can hold at most ${ASSIGN_FILE_LIMITS.lines} lines`);
    }
    const typed = ASSIGN_FILE_COLUMNS.map((column) => [
      column,
      cells[places.get(column) ?? -1]?.trim() ?? '',
    ]);
    const extra = cells.slice(width).some((more) => more.trim() !== '');
    const [course, after = ''] = cells.slice(places.get('course') ?? cells.length);
    lines.push({
      ...{ line, typed: Object.fromEntries(typed) as AssignLine['typed'], extra },
      ...(after.trim() !== '' && { joined: `${course.trim()}, ${after.trim()}` }),
    });
  }
  if (lines.length === 0) {
    throw fileFault('file.empty', 'The file names its columns but nobody to assign a course to');
  }
  return { encoding, ignoredColumns: ignored, lines };
}
