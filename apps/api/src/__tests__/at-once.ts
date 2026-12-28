import { setTimeout as sleep } from 'node:timers/promises';
import { type Response } from 'supertest';
import { openRealPostgres, seedOrganisation, type RealPostgres } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from './world.js';

// The in-process database has one connection, so no two requests ever run at once on it. These
// need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
export const POSTGRES_URL = process.env.TEST_POSTGRES_URL;

const POLL_MS = 20;
const PATIENCE_MS = 10_000;

export interface RealWorld extends World {
  real: RealPostgres;
  /** Two admins of a company that nobody else is in. */
  twoAdmins: () => Promise<[Actor, Actor]>;
}

/** The app on a real Postgres with many connections, where two requests really run at once. */
export async function openRealWorld(
  name: string,
  options: Parameters<typeof openWorld>[0] = {},
): Promise<RealWorld> {
  const real = await openRealPostgres(POSTGRES_URL ?? '', name);
  const world = await openWorld({
    ...options,
    on: { db: real.db as unknown as World['db'], close: real.close },
  });
  const twoAdmins: RealWorld['twoAdmins'] = async () => {
    const company = await seedOrganisation(world.db);
    return [await world.actor(['admin'], company), await world.actor(['admin'], company)];
  };
  return { ...world, real, twoAdmins };
}

async function untilWaiting({ pool }: RealPostgres, count: number): Promise<void> {
  const end = Date.now() + PATIENCE_MS;
  for (;;) {
    const { rowCount } = await pool.query(`select 1 from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`);
    if ((rowCount ?? 0) >= count) {
      return;
    }
    if (Date.now() > end) {
      throw new Error(`${rowCount} of ${count} requests waited for a lock`);
    }
    await sleep(POLL_MS);
  }
}

type Send = () => PromiseLike<Response>;

/**
 * Sends the requests in this order, and lets none of them write to the table before each has read
 * what it needs and waits. What one request takes for granted, the other then changes.
 */
export async function meetAt(
  real: RealPostgres,
  table: string,
  requests: Send[],
): Promise<Response[]> {
  const gate = await real.pool.connect();
  try {
    await gate.query('begin');
    await gate.query(`lock table "${table}" in share mode`);
    const sent: Promise<Response>[] = [];
    for (const send of requests) {
      // A request is only sent once somebody waits for its answer.
      sent.push(Promise.resolve(send()));
      await untilWaiting(real, sent.length);
    }
    await gate.query('commit');
    return await Promise.all(sent);
  } finally {
    // Closed, so that a test that failed on the way holds nobody up.
    gate.release(true);
  }
}

export const statusesOf = (answers: Response[]): number[] => answers.map(({ status }) => status);
