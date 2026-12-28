import { type Transaction } from '../../audit.js';
import { type Database } from '../../sign-in.js';

/** All that the preview of a course gets of the database: one read at a time. */
export type ReadOnly = <T>(read: (tx: Transaction) => Promise<T>) => Promise<T>;

/** A preview saves nothing because PostgreSQL refuses every write in here, whoever tries it. */
export const readOnly =
  (db: () => Database): ReadOnly =>
  (read) =>
    db().transaction(read, { isolationLevel: 'repeatable read', accessMode: 'read only' });
