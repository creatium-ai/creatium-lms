import {
  GRADE_FILE_COLUMNS,
  type GradeFileCheckResponse,
  type GradeFileRow,
} from '@open-lms/contracts';
import { reasonText } from './copy';

/** What the download says of each line. They are there to be read, not to be used. */
const ABOUT = ['line', 'problem'];

/** The columns of a file that are not used, without those the download adds itself. */
export const notUsed = (columns: readonly string[]): string[] =>
  columns.filter((column) => !ABOUT.includes(column.toLowerCase()));

export const rowsOf = (
  { rows }: GradeFileCheckResponse,
  outcome: GradeFileRow['outcome'],
): GradeFileRow[] => rows.filter((row) => row.outcome === outcome);

/** The lines that were left out, as a file that can be fixed and chosen as it is. */
export const leftOutRows = (check: GradeFileCheckResponse): string[][] => [
  [...ABOUT, ...GRADE_FILE_COLUMNS],
  ...rowsOf(check, 'refused').map((row) => [
    String(row.line),
    reasonText(row),
    ...GRADE_FILE_COLUMNS.map((column) => row.typed[column]),
  ]),
];
