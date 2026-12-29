import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

/**
 * Does `work` only while nobody else, on this server or another one, does the same for this
 * address. Undefined when somebody does: nothing was done, and it does not wait for them. The lock
 * goes with the transaction, so a server that stops cannot leave it behind.
 *
 * `work` must not use the database beside `tx`: this holds one connection until it is over.
 */
export async function aloneWithAddress<T>(
  db: Database,
  email: string,
  work: (tx: Transaction) => Promise<T>,
): Promise<{ result: T } | undefined> {
  return db.transaction(async (tx) => {
    const [lock] = await rowsOf<{ free: boolean }>(
      tx,
      sql`select pg_try_advisory_xact_lock(hashtextextended('invites.join:' || lower(${email}), 0)) as free`,
    );
    return lock?.free ? { result: await work(tx) } : undefined;
  });
}
