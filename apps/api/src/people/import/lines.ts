import { IMPORT_LIMITS, NewPersonBody, textOfCell, type ImportReason } from '@open-lms/contracts';
import { type OwnFieldRow } from '@open-lms/db';
import { givenNames, readTable, type Columns } from './columns.js';
import { decodeFile, type Encoding } from './decode.js';
import { fileFault } from './fault.js';
import { MANAGER, START_DATE, workHeadings } from './work-columns.js';

type Column = 'email' | 'name' | 'team' | 'role';
const COLUMNS: Columns<Column> = {
  knownAs: new Map([
    ['email', 'email'],
    ['e mail', 'email'],
    ['email address', 'email'],
    ['e mail address', 'email'],
    ['name', 'name'],
    ['full name', 'name'],
    ['display name', 'name'],
    ['team', 'team'],
    ['role', 'role'],
  ]),
  needed: ['email'],
};
// Every name above is reserved, so no field of the company can take the place of one. Those of the
// work columns give way to a field that had the name first.
const columnsWith = (fields: readonly OwnFieldRow[]): Columns<string> => ({
  ...COLUMNS,
  knownAs: new Map([...COLUMNS.knownAs, ...workHeadings(fields)]),
  given: givenNames(fields.map(({ name }) => name)),
});

/** One person of the file: the cells as typed, and what could be read from them alone. */
export interface ImportLine {
  line: number;
  cells: Record<Column, string>;
  /** The cells of the company's own fields, in the order of the file's `ownFields`. */
  own: string[];
  /** The cells of the direct manager and the start date, in a file that has a column for one. */
  work?: { manager: string; startDate: string };
  /** Set when the line can be read far enough to know who it is about. */
  email?: string;
  /** Why it cannot, when it cannot. */
  problem?: ImportReason;
}

export interface ImportFile {
  encoding: Encoding;
  ignoredColumns: string[];
  /** The own fields of the company that the file has a column for, in its order. */
  ownFields: OwnFieldRow[];
  lines: ImportLine[];
}

const Email = NewPersonBody.shape.email;

function whoIs(typed: string, seen: Set<string>): Pick<ImportLine, 'email' | 'problem'> {
  if (typed === '') {
    return { problem: 'no_email' };
  }
  const email = Email.safeParse(typed);
  if (!email.success) {
    return { problem: 'invalid_email' };
  }
  if (seen.has(email.data)) {
    return { problem: 'duplicate' };
  }
  seen.add(email.data);
  return { email: email.data };
}

/** The own fields that have a column, in the order of the columns. */
const ownFieldsAt = (fields: readonly OwnFieldRow[], places: ReadonlyMap<string, number>) =>
  fields
    .map((field) => ({ field, at: places.get(field.name) ?? -1 }))
    .filter(({ at }) => at >= 0)
    .sort((one, other) => one.at - other.at);

/** Where the work columns are, or undefined in a file without any. */
function workAt(places: ReadonlyMap<string, number>) {
  const [manager, startDate] = [places.get(MANAGER), places.get(START_DATE)];
  return manager === undefined && startDate === undefined ? undefined : { manager, startDate };
}

/**
 * Reads the whole file, or throws what is wrong with it as a whole. Nothing is looked up: `fields`
 * are the company's own that a column may be for.
 */
export function readFile(bytes: Buffer, fields: readonly OwnFieldRow[] = []): ImportFile {
  const { text, encoding } = decodeFile(bytes);
  const { places, width, ignored, records } = readTable(text, columnsWith(fields));
  const ownFields = ownFieldsAt(fields, places);
  const work = workAt(places);
  const seen = new Set<string>();
  const lines: ImportLine[] = [];
  for (const { line, cells } of records) {
    if (lines.length === IMPORT_LIMITS.lines) {
      throw fileFault('file.lines', `A file can hold at most ${IMPORT_LIMITS.lines} people`);
    }
    const cellAt = (at = -1): string => textOfCell(cells[at] ?? '').trim();
    const cell = (column: Column): string => cellAt(places.get(column));
    const typed = {
      email: cell('email'),
      name: cell('name'),
      team: cell('team'),
      role: cell('role'),
    };
    const extra = cells.slice(width).some((more) => more.trim() !== '');
    const who = extra ? ({ problem: 'extra_cells' } as const) : whoIs(typed.email, seen);
    lines.push({
      ...{ line, cells: typed, own: ownFields.map(({ at }) => cellAt(at)) },
      ...(work && {
        work: { manager: cellAt(work.manager), startDate: cellAt(work.startDate) },
      }),
      ...who,
    });
  }
  if (lines.length === 0) {
    throw fileFault('file.empty', 'The file names its columns but no people');
  }
  return {
    encoding,
    ignoredColumns: ignored,
    ownFields: ownFields.map(({ field }) => field),
    lines,
  };
}
