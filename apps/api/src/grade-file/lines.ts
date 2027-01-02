import {
  GRADE_FILE_COLUMNS,
  GRADE_FILE_LIMITS,
  textOfCell,
  type GradeFileColumn,
} from '@open-lms/contracts';
import { readTable, type Columns } from '../people/import/columns.js';
import { decodeFile, type Encoding } from '../people/import/decode.js';
import { fileFault } from '../people/import/fault.js';

const COLUMNS: Columns<GradeFileColumn> = {
  knownAs: new Map([
    ['email', 'email'],
    ['e mail', 'email'],
    ['email address', 'email'],
    ['lesson', 'lesson'],
    ['lesson title', 'lesson'],
    ['lesson name', 'lesson'],
    ['score', 'score'],
    ['new score', 'score'],
    ['reason', 'reason'],
  ]),
  needed: GRADE_FILE_COLUMNS,
};

/** One person and one lesson, with the cells as typed. */
export interface GradeLine {
  line: number;
  typed: Record<GradeFileColumn, string>;
  /** More cells than the first line names: nobody can say which of them is which. */
  extra: boolean;
}

export interface GradeFile {
  encoding: Encoding;
  ignoredColumns: string[];
  lines: GradeLine[];
}

/** Reads the whole file, or throws what is wrong with it as a whole. Nothing is looked up. */
export function readFile(bytes: Buffer): GradeFile {
  const { text, encoding } = decodeFile(bytes);
  const { places, width, ignored, records } = readTable(text, COLUMNS);
  const lines: GradeLine[] = [];
  for (const { line, cells: written } of records) {
    if (lines.length === GRADE_FILE_LIMITS.lines) {
      throw fileFault('file.lines', `A file can hold at most ${GRADE_FILE_LIMITS.lines} lines`);
    }
    const cells = written.map(textOfCell);
    const cell = (column: GradeFileColumn) => cells[places.get(column) ?? -1]?.trim() ?? '';
    const typed = {
      email: cell('email'),
      lesson: cell('lesson'),
      score: cell('score'),
      reason: cell('reason'),
    };
    lines.push({ line, typed, extra: cells.slice(width).some((more) => more.trim() !== '') });
  }
  if (lines.length === 0) {
    throw fileFault('file.empty', 'The file names its columns but has no score');
  }
  return { encoding, ignoredColumns: ignored, lines };
}
