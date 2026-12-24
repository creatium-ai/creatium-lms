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
import { companyOfKey } from './key.js';
import { readMovedPage, type MovedPage } from './read.js';

// What the old LMS hands over. A key opens one company, and only that one: no request names it.

/** `unknown`: no move has this key. `not_paused`: people could still change what is copied. */
export type NotSent = 'unknown' | 'not_paused';

export interface MovedSize {
  /** How many rows each table has, in the order they can be written in. */
  rows: MovedCounts;
  files: number;
  bytes: number;
}

async function whilePaused<Sent>(
  db: Database,
  keyHash: string,
  send: (organisationId: string) => Promise<Sent>,
): Promise<Sent | NotSent> {
  const company = await companyOfKey(db, keyHash);
  if (!company) {
    return 'unknown';
  }
  return company.paused ? send(company.organisationId) : 'not_paused';
}

/** How much there is. The new LMS asks before the pause, to see that it has the room. */
export async function sizeOfMove(db: Database, keyHash: string): Promise<MovedSize | undefined> {
  const company = await companyOfKey(db, keyHash);
  if (!company) {
    return undefined;
  }
  const rows = await countMovedRows(db, company.organisationId);
  return { rows, ...(await sizeOfMovedFiles(db, company.organisationId)) };
}

export const sendMovedPage = (
  db: Database,
  keyHash: string,
  { table, after }: { table: string; after: readonly string[] | null },
): Promise<MovedPage | NotSent> =>
  whilePaused(db, keyHash, (organisationId) => readMovedPage(db, organisationId, table, after));

export const sendMovedFiles = (
  db: Database,
  keyHash: string,
  after: MovedFileName | null,
): Promise<MovedFiles | NotSent> =>
  whilePaused(db, keyHash, (organisationId) => readMovedFiles(db, organisationId, after));

/** Where one file is. `undefined`: the company has none by that name. */
export const sendMovedFile = (
  db: Database,
  keyHash: string,
  name: MovedFileName,
): Promise<MovedFile | undefined | NotSent> =>
  whilePaused(db, keyHash, (organisationId) => findMovedFile(db, organisationId, name));
