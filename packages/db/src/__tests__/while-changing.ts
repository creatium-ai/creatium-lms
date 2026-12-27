import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../schema.js';
import { type RealPostgres } from './real-postgres.js';
import { type TestDb } from './test-db.js';

export type Change = (other: TestDb) => Promise<unknown>;

const POLL_MS = 20;
const PATIENCE_MS = 10_000;

/** How many connections of this database wait for a lock another one holds. */
async function waiting({ pool }: RealPostgres): Promise<number> {
  const { rows } = await pool.query(`select 1 from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`);
  return rows.length;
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
 * Until this many writers stand in line. Two that go for one row get it in the order they came,
 * but only once both wait: one that comes as the row is let go can take it before the first wakes.
 */
export async function untilWaiting(real: RealPostgres, count: number): Promise<void> {
  const end = Date.now() + PATIENCE_MS;
  let now = await waiting(real);
  while (now < count) {
    if (Date.now() > end) {
      throw new Error(`${now} of ${count} writers waited for a lock`);
    }
    await sleep(POLL_MS);
    now = await waiting(real);
  }
}

/**
 * For a change that has a transaction of its own: its commit would end the one around it, and
 * nothing would be held. This way it is saved only when the change around it is.
 */
export const partOf = (other: TestDb): TestDb => {
  // Given on as it is, so that a transaction inside this one does not save it either.
  const part: TestDb = Object.assign(Object.create(other) as TestDb, {
    transaction: (work: (tx: TestDb) => unknown) => work(part),
  });
  return part;
};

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
  let isCommitted = false;
  try {
    await client.query('begin');
    const other = drizzle(client, { schema }) as unknown as TestDb;
    await change(other);
    let done = false;
    const answer = Promise.resolve(write()).finally(() => (done = true));
    while (!done && (await waiting(real)) === 0) {
      await sleep(POLL_MS);
    }
    await meanwhile?.(other);
    await client.query('commit');
    isCommitted = true;
    return await answer;
  } finally {
    // Closed unless committed: given back open, it would hold its locks on the tests after it.
    client.release(!isCommitted);
  }
}
