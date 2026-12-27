import { setTimeout as sleep } from 'node:timers/promises';
import { drizzle } from 'drizzle-orm/node-postgres';
import { type PoolClient } from 'pg';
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
export const partOf = (other: TestDb): TestDb => {
  // Given on as it is, so that a transaction inside this one does not save it either.
  const part: TestDb = Object.assign(Object.create(other) as TestDb, {
    transaction: (work: (tx: TestDb) => unknown) => work(part),
  });
  return part;
};

/** The transaction that is open on this connection, if it wrote something or was asked for its id. */
async function openOn(client: PoolClient): Promise<string | null> {
  const { rows } = await client.query<{ id: string | null }>(
    'select pg_current_xact_id_if_assigned()::text as "id"',
  );
  return rows[0].id;
}

/** Begins one, and gives the look whether it is still the one that is open. */
async function begin(client: PoolClient): Promise<() => Promise<void>> {
  await client.query('begin');
  await client.query('select pg_current_xact_id()');
  const begun = await openOn(client);
  return async () => {
    if ((await openOn(client)) !== begun) {
      throw new Error(
        'The change has ended the transaction around it, so nothing is held. Give it partOf(other).',
      );
    }
  };
}

/** Until the write is done, or waits for a lock that someone else holds. */
async function doneOrWaiting(real: RealPostgres, answer: Promise<unknown>): Promise<void> {
  let done = false;
  const end = () => (done = true);
  answer.then(end, end);
  while (!done && !(await isWaiting(real))) {
    await sleep(POLL_MS);
  }
}

/**
 * Makes a change and keeps it uncommitted until the write is waiting for it. What `meanwhile`
 * does then is part of the change. One with a transaction of its own needs `partOf`: without it
 * this fails, as the write would come after the change and not beside it.
 */
export async function whileChanging<T>(
  real: RealPostgres,
  change: Change,
  write: () => T,
  meanwhile?: Change,
): Promise<Awaited<T>> {
  const client = await real.pool.connect();
  try {
    const checkIsOpen = await begin(client);
    const other = drizzle(client, { schema }) as unknown as TestDb;
    await change(other);
    await checkIsOpen();
    const answer = Promise.resolve(write());
    await doneOrWaiting(real, answer);
    await meanwhile?.(other);
    await checkIsOpen();
    await client.query('commit');
    return await answer;
  } catch (failure) {
    // It would go back to the others with what it holds.
    await client.query('rollback');
    throw failure;
  } finally {
    client.release();
  }
}
