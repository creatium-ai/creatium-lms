import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { anyone } from '../../__tests__/every-table-seeds.js';
import { policy } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import type { Transaction } from '../../audit.js';
import { saveLearnerTheme } from '../../brand.js';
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

const held = (tx: Transaction, id: string) =>
  tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(eq(organisations.id, id))
    .$dynamic();

/** Makes the first change, waits until the retry stands behind it, and only then goes on. */
async function retryDuring<T>(
  first: (tx: Transaction) => Promise<unknown>,
  start: () => ReturnType<typeof retryAsAdmin>,
  then: (tx: Transaction) => Promise<T>,
) {
  let retry: ReturnType<typeof retryAsAdmin> | undefined;
  const changed = await pg.db.transaction(async (tx) => {
    await first(tx);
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
    return then(tx);
  });
  return { changed, retry: retry! };
}

it.skipIf(!url)('a retry waits for an import that is canceled at the same time', async () => {
  const { organisationId, id, run } = await failedImport();
  const actor = { organisationId, id, requestId: 'retry-cancel' };
  const { changed, retry } = await retryDuring(
    (tx) => held(tx, organisationId).for('update'),
    () => retryAsAdmin(pg.db, actor, anyone, 'company-import', run),
    (tx) => cancelArrival(tx as unknown as Database, organisationId),
  );
  expect(changed).toMatchObject({ organisationId });
  // A canceled import is still the worker's to clean up, so the retry may go on.
  await expect(retry).resolves.toBe('requested');
});

it.skipIf(!url)('a retry is refused behind an import that stops at the same time', async () => {
  await pg.db.delete(organisations);
  const { organisationId, id, run } = await failedImport();
  const actor = { organisationId, id, requestId: 'retry-stopped' };
  const stopped = eq(companyArrivals.organisationId, organisationId);
  const { retry } = await retryDuring(
    (tx) => tx.update(companyArrivals).set({ trouble: 'later' }).where(stopped),
    () => retryAsAdmin(pg.db, actor, anyone, 'company-import', run),
    async () => undefined,
  );
  await expect(retry).resolves.toBe('refused');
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
    const { retry } = await retryDuring(
      (tx) => tx.delete(roleAssignments).where(eq(roleAssignments.userId, id)),
      start,
      // What removes the roles of a group holds the company as well.
      (tx) => held(tx, organisationId).for('no key update'),
    );
    await expect(retry).resolves.toBe('not_allowed');
    expect(await retryRequests()).toEqual([]);
  });

  it('is refused once the company is closed', async () => {
    const { organisationId, start } = await failedMail();
    const change = (values: Partial<typeof organisations.$inferInsert>) => (tx: Transaction) =>
      tx.update(organisations).set(values).where(eq(organisations.id, organisationId));
    const { retry } = await retryDuring(
      change({ closedAt: new Date() }),
      start,
      change({ name: 'Closed' }),
    );
    await expect(retry).rejects.toThrow(CompanyClosedError);
    expect(await retryRequests()).toEqual([]);
  });

  it('does not wait for a company that is held for a change, which goes on afterwards', async () => {
    const { organisationId, start } = await failedMail();
    await pg.db.transaction(async (tx) => {
      await held(tx, organisationId).for('no key update');
      await expect(start()).resolves.toBe('requested');
      await tx
        .update(organisations)
        .set({ name: 'Renamed' })
        .where(eq(organisations.id, organisationId));
    });
    expect(await retryRequests()).toHaveLength(1);
  });

  it('and a new look at the same time both go through', async () => {
    const { organisationId, id, start } = await failedMail();
    const actor = { organisationId, id, requestId: 'look' };
    for (let round = 0; round < 20; round += 1) {
      await Promise.all([start(), saveLearnerTheme(pg.db, actor, round % 2 ? 'atlas' : 'paper')]);
    }
    expect(await retryRequests()).toHaveLength(1);
  });
});
