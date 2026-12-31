import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { anyone } from '../../__tests__/every-table-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { cancelArrival } from '../../move/arrival.js';
import { companyArrivals, organisations, users } from '../../schema.js';
import type { Database } from '../../sign-in.js';
import { retryAsAdmin } from '../admin.js';
import { finishJob, startJob } from '../runs.js';

const url = process.env.TEST_POSTGRES_URL;
let pg: RealPostgres;

beforeAll(async () => {
  if (url) {
    pg = await openRealPostgres(url, 'job_cancel');
  }
});
afterAll(() => pg?.close());

async function failedImport() {
  const [{ id: organisationId }] = await pg.db
    .insert(organisations)
    .values({ name: 'Test' })
    .returning();
  const [{ id }] = await pg.db
    .insert(users)
    .values({ organisationId, email: 'admin@example.test' })
    .returning();
  await pg.db.insert(companyArrivals).values({
    organisationId,
    adminId: id,
    step: 'copying',
    origin: 'https://old.example.test',
    company: 'Test',
    sealedKey: 'sealed',
    sealedWith: 'key',
    counts: {},
    files: 0,
    bytes: 0,
  });
  const run = await startJob(pg.db, 'company-import');
  await finishJob(pg.db, 'company-import', run!, { outcome: 'failed', failures: 1 });
  return { organisationId, id, run: run! };
}

it.skipIf(!url)('a retry waits for an import that is canceled at the same time', async () => {
  const { organisationId, id, run } = await failedImport();
  const actor = { organisationId, id, requestId: 'retry-cancel' };
  let retry: ReturnType<typeof retryAsAdmin> | undefined;
  const canceled = await pg.db.transaction(async (tx) => {
    const own = eq(organisations.id, organisationId);
    await tx.select({ id: organisations.id }).from(organisations).where(own).for('update');
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    retry = retryAsAdmin(pg.db, actor, anyone, 'company-import', run);
    void retry.catch(() => undefined);
    await vi.waitFor(
      async () => {
        const waiting = await pg.pool.query(
          'select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))',
          [rows[0].pid],
        );
        expect(waiting.rowCount).toBe(1);
      },
      { timeout: 10_000 },
    );
    return cancelArrival(tx as unknown as Database, organisationId);
  });
  expect(canceled).toMatchObject({ organisationId });
  // A canceled import is still the worker's to clean up, so the retry may go on.
  await expect(retry).resolves.toBe('requested');
});
