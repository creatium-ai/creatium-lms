import {
  movedTableNames,
  tablesToTie,
  tieMovedPage,
  writeMovedPage,
  type Database,
  type MovedRow,
  type Transaction,
} from '@open-lms/db';
import { type OldLms } from './old-lms.js';
import { patiently, type Patience } from './patiently.js';

/** `startMoveIn` writes the company's own row, before all others. */
const COMPANY = 'organisations';

/** What is copied next: rows are written first, and then tied to the ones that came later. */
export interface RowsPlace {
  step: 'write' | 'tie';
  table: string;
  after: string[] | null;
}

export interface RowsCopy {
  db: Database;
  old: OldLms;
  key: string;
  organisationId: string;
  patience: Patience;
  /** Keeps the place in the same step as the page before it, so a restart goes on from there. */
  reached: (tx: Transaction, place: RowsPlace | null, rows: number) => Promise<void>;
}

const everyTable = (): Omit<RowsPlace, 'after'>[] => [
  ...movedTableNames()
    .filter((table) => table !== COMPANY)
    .map((table) => ({ step: 'write' as const, table })),
  ...tablesToTie().map((table) => ({ step: 'tie' as const, table })),
];

export const firstRows = (): RowsPlace => ({ ...everyTable()[0], after: null });

/** The next page of the same table, or the first one of the next table. Null after the last. */
function following({ step, table }: RowsPlace, next: string[] | null): RowsPlace | null {
  if (next) {
    return { step, table, after: next };
  }
  const all = everyTable();
  const at = all.findIndex((one) => one.step === step && one.table === table);
  const then = all[at + 1];
  return then ? { ...then, after: null } : null;
}

const putIn = (tx: Transaction, id: string, { step, table }: RowsPlace, rows: MovedRow[]) =>
  step === 'write' ? writeMovedPage(tx, id, table, rows) : tieMovedPage(tx, id, table, rows);

/** Copies every row from `from` on. The company stays closed: `finishMoveIn` opens it. */
export async function copyRows(copy: RowsCopy, from: RowsPlace): Promise<void> {
  const { db, old, key, organisationId, patience, reached } = copy;
  let place: RowsPlace | null = from;
  while (place) {
    const at: RowsPlace = place;
    const { rows, next } = await patiently(() => old.rows(key, at.table, at.after), patience);
    const then = following(at, next);
    await db.transaction(async (tx) => {
      await putIn(tx, organisationId, at, rows);
      await reached(tx, then, at.step === 'write' ? rows.length : 0);
    });
    place = then;
  }
}
