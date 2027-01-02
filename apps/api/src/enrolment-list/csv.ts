import { ENROLMENT_LIST_COLUMNS, type EnrolmentListColumn } from '@open-lms/contracts';
import { typedLines } from '../assign-file/lines.js';
import { readTable, type Columns } from '../people/import/columns.js';
import { type ListFile, type ListLine } from './line.js';

const COLUMNS: Columns<EnrolmentListColumn> = {
  knownAs: new Map([
    ['email', 'email'],
    ['e mail', 'email'],
    ['email address', 'email'],
    ['course', 'course'],
    ['course title', 'course'],
    ['course name', 'course'],
    ['change', 'change'],
    ['add or remove', 'change'],
  ]),
  otherwise: new Map([
    ['user name', 'email'],
    ['username', 'email'],
    ['course id', 'course'],
    ['action', 'change'],
    ['operation', 'change'],
    ['status', 'change'],
  ]),
  needed: ['email', 'course', 'change'],
};

/** The words other systems use for the two, in small letters. */
const CHANGES: ReadonlyMap<string, ListLine['change']> = new Map([
  ...['add', 'added', 'enroll', 'enrol', 'enrolled', 'active'].map(
    (word) => [word, 'add'] as const,
  ),
  ...['remove', 'removed', 'delete', 'deleted', 'drop', 'dropped', 'unenroll', 'unenrol'].map(
    (word) => [word, 'remove'] as const,
  ),
]);

/** A CSV list: one line for each person and course, with what to do. */
export function readCsv(text: string): Omit<ListFile, 'encoding'> {
  const table = readTable(text, COLUMNS);
  const lines = typedLines(table, ENROLMENT_LIST_COLUMNS, 'course').map((line): ListLine => {
    const change = CHANGES.get(line.typed.change.toLowerCase());
    // With a cell too many, what stands there can be a part of the title.
    return change || line.extra
      ? { ...line, change: change ?? 'add' }
      : { ...line, change: 'add', reason: 'bad_change' };
  });
  return { format: 'csv', separator: table.separator, ignoredColumns: table.ignored, lines };
}
