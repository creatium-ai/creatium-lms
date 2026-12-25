import { type Database } from '../sign-in.js';
import { countMovedRows, type MovedCounts } from './count.js';
import {
  findMovedFile,
  readMovedFiles,
  sizeOfMovedFiles,
  type MovedFile,
  type MovedFileName,
  type MovedFiles,
} from './files.js';
import { companyOfKey, type MoveKey } from './key.js';
import { movedLayout } from './layout.js';
import { readMovedPage, type MovedPage } from './read.js';

// What the old LMS hands over. A key opens one company, and only that one: no request names it.

/** `unknown`: no move has this key. `not_paused`: people could still change what is copied. */
export type NotSent = 'unknown' | 'not_paused';

export interface MovedSize {
  /** Which tables and columns move. The new LMS copies only when its own are the same. */
  layout: string;
  /** How many rows each table has, in the order they can be written in. */
  rows: MovedCounts;
  files: number;
  bytes: number;
}

async function whilePaused<Sent>(
  db: Database,
  key: MoveKey,
  send: (organisationId: string) => Promise<Sent>,
): Promise<Sent | NotSent> {
  const company = await companyOfKey(db, key);
  if (!company) {
    return 'unknown';
  }
  return company.paused ? send(company.organisationId) : 'not_paused';
}

/** How much there is. The new LMS asks before the pause, to see that it has the room. */
export async function sizeOfMove(db: Database, key: MoveKey): Promise<MovedSize | undefined> {
  const company = await companyOfKey(db, key);
  if (!company) {
    return undefined;
  }
  const rows = await countMovedRows(db, company.organisationId);
  return { layout: movedLayout(), rows, ...(await sizeOfMovedFiles(db, company.organisationId)) };
}

export const sendMovedPage = (
  db: Database,
  key: MoveKey,
  { table, after }: { table: string; after: readonly string[] | null },
): Promise<MovedPage | NotSent> =>
  whilePaused(db, key, (organisationId) => readMovedPage(db, organisationId, table, after));

export const sendMovedFiles = (
  db: Database,
  key: MoveKey,
  after: MovedFileName | null,
): Promise<MovedFiles | NotSent> =>
  whilePaused(db, key, (organisationId) => readMovedFiles(db, organisationId, after));

/** Where one file is. `undefined`: the company has none by that name. */
export const sendMovedFile = (
  db: Database,
  key: MoveKey,
  name: MovedFileName,
): Promise<MovedFile | undefined | NotSent> =>
  whilePaused(db, key, (organisationId) => findMovedFile(db, organisationId, name));
