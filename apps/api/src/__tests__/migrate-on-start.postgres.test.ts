import { setTimeout as sleep } from 'node:timers/promises';
import { openRealPostgres, type RealPostgres } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateOnStart } from '../migrate.js';
import { POSTGRES_URL } from './at-once.js';

// A migration of a large table takes as long as it takes. Cut off, the next start begins it again.
describe.skipIf(!POSTGRES_URL)('migrations at the start', { timeout: 60_000 }, () => {
  let real: RealPostgres;

  beforeAll(async () => {
    real = await openRealPostgres(POSTGRES_URL ?? '', 'migrate_on_start');
  }, 60_000);
  afterAll(() => real.close());

  it('are not held to the limit on a statement', async () => {
    const env = {
      MIGRATE_ON_START: 'true',
      DATABASE_URL: real.pool.options.connectionString,
      DB_STATEMENT_LIMIT_SECONDS: '1',
    };
    const gate = await real.pool.connect();
    await gate.query('begin');
    await gate.query('lock table drizzle.__drizzle_migrations in access exclusive mode');

    const migrated = Promise.allSettled([migrateOnStart(env)]);
    await sleep(1500);
    await gate.query('commit');
    gate.release();

    expect(await migrated).toEqual([{ status: 'fulfilled', value: undefined }]);
  });
});
