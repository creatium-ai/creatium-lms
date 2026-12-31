import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { anyone } from '../../__tests__/every-table-seeds.js';
import { policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import type { Transaction } from '../../audit.js';
import { CompanyClosedError } from '../../company-access.js';
import { cancelArrival } from '../../move/arrival.js';
import { companyArrivals, organisations, roleAssignments, users } from '../../schema.js';
import type { Database } from '../../sign-in.js';
import { retryAsAdmin } from '../admin.js';
import { finishJob, readJobs, startJob } from '../runs.js';

const url = process.env.TEST_POSTGRES_URL;
let pg: RealPostgres;

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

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

/** Holds the company, waits until the retry stands behind it, and only then makes the change. */
async function retryDuring<T>(
  organisationId: string,
  start: () => ReturnType<typeof retryAsAdmin>,
  change: (tx: Transaction) => Promise<T>,
) {
  let retry: ReturnType<typeof retryAsAdmin> | undefined;
  const changed = await pg.db.transaction(async (tx) => {
    const own = eq(organisations.id, organisationId);
    await tx.select({ id: organisations.id }).from(organisations).where(own).for('no key update');
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    retry = start();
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
    return change(tx);
  });
  return { changed, retry: retry! };
}

it.skipIf(!url)('a retry waits for an import that is canceled at the same time', async () => {
  const { organisationId, id, run } = await failedImport();
  const actor = { organisationId, id, requestId: 'retry-cancel' };
  const { changed, retry } = await retryDuring(
    organisationId,
    () => retryAsAdmin(pg.db, actor, anyone, 'company-import', run),
    (tx) => cancelArrival(tx as unknown as Database, organisationId),
  );
  expect(changed).toMatchObject({ organisationId });
  // A canceled import is still the worker's to clean up, so the retry may go on.
  await expect(retry).resolves.toBe('requested');
});

describe.skipIf(!url)('a retry behind a change that ends it', () => {
  const retryRequests = async () =>
    (await readJobs(pg.db)).filter((run) => run.name === 'mail' && run.retryRunId);

  async function failedMail() {
    await pg.db.delete(organisations);
    const { organisationId, id } = await failedImport();
    await pg.db
      .insert(roleAssignments)
      .values({ organisationId, userId: id, role: 'it_admin', source: 'Group' });
    const run = await startJob(pg.db, 'mail');
    await finishJob(pg.db, 'mail', run!, { outcome: 'failed', failures: 1 });
    const actor = { organisationId, id, requestId: 'retry-ended' };
    return {
      organisationId,
      id,
      start: () => retryAsAdmin(pg.db, actor, policy('people'), 'mail', run!),
    };
  }

  it('is refused once the last role of the admin is gone', async () => {
    const { organisationId, id, start } = await failedMail();
    const { retry } = await retryDuring(organisationId, start, (tx) =>
      tx.delete(roleAssignments).where(eq(roleAssignments.userId, id)),
    );
    await expect(retry).resolves.toBe('not_allowed');
    expect(await retryRequests()).toEqual([]);
  });

  it('is refused once the company is closed', async () => {
    const { organisationId, start } = await failedMail();
    const { retry } = await retryDuring(organisationId, start, (tx) =>
      tx
        .update(organisations)
        .set({ closedAt: new Date() })
        .where(eq(organisations.id, organisationId)),
    );
    await expect(retry).rejects.toThrow(CompanyClosedError);
    expect(await retryRequests()).toEqual([]);
  });
});
