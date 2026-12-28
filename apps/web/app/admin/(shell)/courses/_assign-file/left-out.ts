import { spreadsheetText, type AssignFileRow } from '@open-lms/contracts';
import { reasonText } from '../_copy/assign-lines';

/** What the download says of each line. They are there to be read, not to be used. */
const ABOUT = ['line', 'reason'];
const HEAD = [...ABOUT, 'email', 'course', 'due date', 'access ends'];

/** The columns of a file that are not used, without those the download adds itself. */
export const notUsed = (columns: readonly string[]): string[] =>
  columns.filter((column) => !ABOUT.includes(column.toLowerCase()));

/**
 * The lines that were left out, as a file that can be fixed and chosen as it is: the columns it
 * does not know are not used.
 */
export const leftOutRows = (rows: readonly AssignFileRow[]): string[][] => [
  HEAD,
  ...rows.map((row) => {
    const { email, course, due, ends } = row.typed;
    return [String(row.line), reasonText(row), email, course, due, ends];
  }),
];

/** Whether a cell of these lines gets the mark that keeps a spreadsheet from running it. */
export const hasMarks = (rows: readonly AssignFileRow[]): boolean =>
  leftOutRows(rows).some((cells) => cells.some((cell) => spreadsheetText(cell) !== cell));
