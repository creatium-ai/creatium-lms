import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDb, ping, type Db } from '../index.js';
import { openFreezingPostgres, type FreezingPostgres } from './freezing-postgres.js';

const url = process.env.TEST_POSTGRES_URL;
const PATIENCE_MS = 200;

describe.skipIf(!url)('asking whether the database answers', () => {
  let postgres: FreezingPostgres;
  let db: Db;

  beforeEach(async () => {
    postgres = await openFreezingPostgres(url ?? '');
    db = createDb(postgres.url);
  });
  // The database goes first: a pool waits for a connection that is still out.
  afterEach(async () => {
    await postgres.close();
    await db.$client.end();
  });

  // A probe asks every few seconds. One connection lost each time would soon leave none.
  it('gives up when it hangs, and keeps no connection for that', async () => {
    expect(await ping(db, PATIENCE_MS)).toBe(true);
    postgres.freeze();

    const late = new Promise((resolve) => setTimeout(resolve, 2000, 'no answer'));
    expect(await Promise.race([ping(db, PATIENCE_MS), late])).toBe(false);
    expect(db.$client.totalCount).toBe(0);
  });
});
