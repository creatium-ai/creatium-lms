import {
  type Database,
  FilesGoneError,
  forgetPackageLeftovers,
  isStillExpected,
  type Transaction,
  withExpectedFiles,
} from '@open-lms/db';
import { type ObjectStore } from '../storage/object-store.js';
import { tookTooLong } from '../storage/storage-errors.js';

interface StoredFiles {
  store: ObjectStore;
  organisationId: string;
  /** Where the files are. `expectFiles` was told before the first was stored. */
  prefix: string;
  /** Told when files nobody needs could not be removed now. The sweep comes for them later. */
  onLeftover: (err: unknown) => void;
}

/**
 * The files go only when it is known that no record names them: the answer of the database can be
 * lost after it saved everything.
 */
async function removeUnkept(
  db: Database,
  { store, organisationId, prefix }: StoredFiles,
  err: unknown,
): Promise<void> {
  if (err instanceof FilesGoneError || (await isStillExpected(db, organisationId, prefix))) {
    await store.deletePrefix(prefix);
    await forgetPackageLeftovers(db, [prefix]);
  }
}

/** Writes the record that names stored files. Without one the files are removed. */
export async function keepPackage<T>(
  db: Database,
  files: StoredFiles,
  add: (tx: Transaction) => Promise<T>,
): Promise<T> {
  const { organisationId, prefix, onLeftover } = files;
  try {
    return await withExpectedFiles(db, organisationId, [prefix], add);
  } catch (err) {
    await removeUnkept(db, files, err).catch(onLeftover);
    throw err instanceof FilesGoneError ? tookTooLong() : err;
  }
}
