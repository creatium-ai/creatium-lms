import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type Database } from '../sign-in.js';

const CANCELLED = '57014';

interface DriverError {
  code?: unknown;
  cause?: DriverError;
}
// Drizzle wraps the driver's error, so the SQLSTATE may sit on the error or on its cause.
const sqlStateOf = (err: unknown): unknown =>
  (err as DriverError | undefined)?.code ?? (err as DriverError | undefined)?.cause?.code;

/**
 * What `read` finds, all at one moment, or `too_slow` when one of its statements takes longer than
 * the limit. The limit ends with the transaction, so the connection goes back without it.
 */
export async function readInTime<T>(
  db: Database,
  timeoutMs: number,
  read: (tx: Transaction) => Promise<T>,
): Promise<{ found: T } | 'too_slow'> {
  try {
    const found = await db.transaction(
      async (tx) => {
        await tx.execute(sql`select set_config('statement_timeout', ${String(timeoutMs)}, true)`);
        return read(tx);
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
    return { found };
  } catch (err) {
    if (sqlStateOf(err) === CANCELLED) {
      return 'too_slow';
    }
    throw err;
  }
}
