import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../schema.js';
import { type RealPostgres } from './real-postgres.js';
import { type TestDb } from './test-db.js';

export type Change = (other: TestDb) => Promise<unknown>;

const POLL_MS = 20;

async function isWaiting({ pool }: RealPostgres): Promise<boolean> {
  const { rows } = await pool.query(`select 1 from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`);
  return rows.length > 0;
}

/** Until somebody waits for a lock that someone else holds. */
export async function untilOneWaits(real: RealPostgres): Promise<void> {
  while (!(await isWaiting(real))) {
    await sleep(POLL_MS);
  }
}

/**
 * For a change that has a transaction of its own: its commit would end the one around it, and
 * nothing would be held. This way it is saved only when the change around it is.
 */
export const partOf = (other: TestDb): TestDb =>
  Object.assign(Object.create(other) as TestDb, {
    transaction: (work: (tx: TestDb) => unknown) => work(other),
  });

/**
 * Makes a change and keeps it uncommitted until the write is waiting for it. What `meanwhile`
 * does then is part of the change. One with a transaction of its own needs `partOf`.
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
