import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { type RealPostgres } from './real-postgres.js';
import { type TestDb } from './test-db.js';

export type Change = (other: TestDb) => Promise<unknown>;

const POLL_MS = 20;

/** What has a transaction of its own, as part of the one that is open. */
export const within = (open: TestDb): Database =>
  Object.assign(Object.create(open) as Database, {
    transaction: (run: (tx: TestDb) => unknown) => run(open),
  });

async function isWaiting({ pool }: RealPostgres): Promise<boolean> {
  const { rows } = await pool.query(`select 1 from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`);
  return rows.length > 0;
}

/**
 * Makes a change and keeps it uncommitted until the write is waiting for it. What `meanwhile`
 * does then is part of the change.
 */
export async function whileChanging<T>(
  real: RealPostgres,
  change: Change,
  write: () => T,
  meanwhile?: Change,
): Promise<Awaited<T>> {
  const client = await real.pool.connect();
  try {
    await client.query('begin');
    const other = drizzle(client, { schema }) as unknown as TestDb;
    await change(other);
    let done = false;
    const answer = Promise.resolve(write()).finally(() => (done = true));
    while (!done && !(await isWaiting(real))) {
      await sleep(POLL_MS);
    }
    await meanwhile?.(other);
    await client.query('commit');
    return await answer;
  } finally {
    client.release();
  }
}
