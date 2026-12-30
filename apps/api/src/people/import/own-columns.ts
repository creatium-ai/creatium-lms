import { createHash } from 'node:crypto';
import { listOwnFields, type Database, type OwnFieldRow } from '@open-lms/db';
import { type Principal } from '../../auth/principal.js';
import { seesOwnFields } from '../own-fields.js';
import { readFile, type ImportFile } from './lines.js';

/**
 * Reads the file, with a column for each own field of the company that it names. A field the caller
 * may not see is one they do not know of, so its name is a heading like any other that is not used.
 */
export async function readPeople(
  db: Database,
  principal: Principal,
  bytes: Buffer,
): Promise<ImportFile> {
  const { fields } = await listOwnFields(db, principal.organisationId, 'person');
  const seesAll = seesOwnFields(principal) === 'all';
  return readFile(
    bytes,
    fields.filter(({ managersSee }) => seesAll || managersSee),
  );
}

/** Stands for these fields and no others, in the order of their columns. */
export const columnsKey = (fields: readonly OwnFieldRow[]): string =>
  createHash('sha256')
    .update(JSON.stringify(fields.map(({ id }) => id)))
    .digest('hex');
