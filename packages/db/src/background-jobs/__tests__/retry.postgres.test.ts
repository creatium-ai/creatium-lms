import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { backgroundJobs } from '../../schema/background-jobs.js';
import type { Database } from '../../sign-in.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import {
  finishJob,
  heartbeatJob,
  readJobs,
  requestRetry,
  startJob,
  type JobName,
} from '../index.js';

const url = process.env.TEST_POSTGRES_URL;
let pg: RealPostgres;

beforeAll(async () => {
  if (url) {
    pg = await openRealPostgres(url, 'job_retry');
  }
});
afterAll(() => pg?.close());

it.runIf(process.env.CI)('has PostgreSQL available in CI', () => {
  expect(url).toBeTruthy();
});

it.skipIf(!url)('permits only one request and one retry run across connections', async () => {
  const run = await startJob(pg.db, 'mail');
  if (!run) {
    throw new Error('Scheduled job did not start');
  }
  await finishJob(pg.db, 'mail', run, { outcome: 'failed', failures: 1 });
  const requests = await Promise.all([
    requestRetry(pg.db, 'mail', run),
    requestRetry(pg.db, 'mail', run),
  ]);
  expect(requests.sort()).toEqual(['already_requested', 'requested']);
  const claimed = await Promise.all([startJob(pg.db, 'mail', true), startJob(pg.db, 'mail', true)]);
  expect(claimed.filter(Boolean)).toHaveLength(1);
  expect(await readJobs(pg.db)).toMatchObject([{ runId: claimed.find(Boolean), retryRunId: run }]);
});

it.skipIf(!url)('a scheduled start and a retry poll launch only one pending retry', async () => {
  const run = await startJob(pg.db, 'old-mail');
  if (!run) {
    throw new Error('Scheduled job did not start');
  }
  await finishJob(pg.db, 'old-mail', run, { outcome: 'failed', failures: 1 });
  expect(await requestRetry(pg.db, 'old-mail', run)).toBe('requested');
  const started = await Promise.all([
    startJob(pg.db, 'old-mail'),
    startJob(pg.db, 'old-mail', true),
  ]);
  expect(started.filter(Boolean)).toHaveLength(1);
  expect(await readJobs(pg.db)).toContainEqual(
    expect.objectContaining({
      name: 'old-mail',
      runId: started.find(Boolean),
      retryRunId: run,
    }),
  );
});

it.skipIf(!url).each(['package-files', 'video-files', 'lesson-files'] as const)(
  'keeps a healthy %s sweep and allows a stale sweep to be taken over',
  async (name) => {
    const original = await startJob(pg.db, name);
    if (!original) {
      throw new Error('Expected an original sweep');
    }
    const age = () =>
      pg.db
        .update(backgroundJobs)
        .set({ heartbeatAt: sql`clock_timestamp() - interval '3 minutes'` })
        .where(eq(backgroundJobs.name, name));
    const current = async () => (await readJobs(pg.db)).find((run) => run.name === name);
    await age();
    await heartbeatJob(pg.db, name, original);
    expect(await current()).toMatchObject({ runId: original, stopped: false });
    expect(await startJob(pg.db, name)).toBeNull();
    expect(await requestRetry(pg.db, name, original)).toBe('refused');

    await age();
    expect(await current()).toMatchObject({ runId: original, stopped: true });
    expect(await requestRetry(pg.db, name, original)).toBe('requested');
    const replacement = await startJob(pg.db, name);
    if (!replacement) {
      throw new Error('Expected a replacement sweep');
    }
    expect(replacement).not.toBe(original);
    expect(await startJob(pg.db, name, true)).toBeNull();
    await heartbeatJob(pg.db, name, original);
    await finishJob(pg.db, name, original, { outcome: 'failed', failures: 1 });
    expect(await current()).toMatchObject({
      runId: replacement,
      retryRunId: original,
      outcome: 'running',
    });
    await finishJob(pg.db, name, replacement, { outcome: 'worked', failures: 0 });
    expect(await current()).toMatchObject({
      runId: replacement,
      retryRunId: null,
      outcome: 'worked',
    });
  },
);

it.skipIf(!url)('lets an operator retry a failed retry using its new run ID', async () => {
  const name = 'course-previews';
  const lastSuccess = new Date('2020-01-01T00:00:00Z');
  const original = await startJob(pg.db, name);
  if (!original) {
    throw new Error('Scheduled job did not start');
  }
  await pg.db.update(backgroundJobs).set({ lastSuccess }).where(eq(backgroundJobs.name, name));
  await finishJob(pg.db, name, original, { outcome: 'failed', failures: 1 });
  expect(await requestRetry(pg.db, name, original)).toBe('requested');

  const retry = await startJob(pg.db, name, true);
  if (!retry) {
    throw new Error('Retry did not start');
  }
  await finishJob(pg.db, name, retry, { outcome: 'failed', failures: 2 });
  const read = async () => (await readJobs(pg.db)).find((job) => job.name === name);
  expect(await read()).toMatchObject({ runId: retry, outcome: 'failed', failures: 2, lastSuccess });
  expect(await requestRetry(pg.db, name, original)).toBe('refused');
  expect(await requestRetry(pg.db, name, retry)).toBe('requested');
  expect(await requestRetry(pg.db, name, retry)).toBe('already_requested');

  const claims = await Promise.all([startJob(pg.db, name, true), startJob(pg.db, name, true)]);
  const recovered = claims.find(Boolean);
  expect(claims.filter(Boolean)).toHaveLength(1);
  expect(recovered).not.toBe(retry);
  await finishJob(pg.db, name, recovered ?? null, { outcome: 'worked', failures: 0 });
  const job = await read();
  expect(job).toMatchObject({ runId: recovered, outcome: 'worked', failures: 0, retryRunId: null });
  expect(job?.lastSuccess?.getTime()).toBeGreaterThan(lastSuccess.getTime());
  expect(await requestRetry(pg.db, name, retry)).toBe('refused');
});

async function staleRetry(name: JobName, retryOnly = false) {
  const run = await startJob(pg.db, name, retryOnly);
  if (!run) {
    throw new Error('Expected a job run');
  }
  await pg.db
    .update(backgroundJobs)
    .set({ heartbeatAt: sql`clock_timestamp() - interval '3 minutes'` })
    .where(eq(backgroundJobs.name, name));
  expect(await requestRetry(pg.db, name, run)).toBe('requested');
  return run;
}

// Keep the first write uncommitted until PostgreSQL confirms the second connection is blocked by it.
async function firstWhileBlocked<T, U>(
  first: (db: Database) => Promise<T>,
  second: () => Promise<U>,
) {
  let waiting: Promise<U> | undefined;
  try {
    const value = await pg.db.transaction(async (tx) => {
      const pid = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      const result = await first(tx as unknown as Database);
      waiting = second();
      void waiting.catch(() => undefined);
      await vi.waitFor(
        async () => {
          const blocked = await pg.pool.query(
            'select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))',
            [pid.rows[0].pid],
          );
          expect(blocked.rowCount).toBe(1);
        },
        { timeout: 10_000 },
      );
      return result;
    });
    return { first: value, second: await waiting };
  } finally {
    await waiting?.catch(() => undefined);
  }
}

it.skipIf(!url).each([
  { name: 'lesson-pages', winner: 'scheduler' },
  { name: 'ready-made-courses', winner: 'retry poll' },
] as const)(
  'replaces a timed-out retry only once when the $winner wins',
  async ({ name, winner }) => {
    const original = await staleRetry(name);
    const expired = await staleRetry(name, true);
    expect(await requestRetry(pg.db, name, original)).toBe('refused');
    expect(await requestRetry(pg.db, name, expired)).toBe('already_requested');

    const pollFirst = winner === 'retry poll';
    const { first, second } = await firstWhileBlocked(
      (db) => startJob(db, name, pollFirst),
      () => startJob(pg.db, name, !pollFirst),
    );
    expect(first).toEqual(expect.any(String));
    expect(second).toBeNull();
    const latest = async () => (await readJobs(pg.db)).find((row) => row.name === name);
    const replacement = await latest();
    expect(replacement).toMatchObject({
      runId: first,
      retryRunId: expired,
      outcome: 'running',
      stopped: false,
    });

    await heartbeatJob(pg.db, name, expired);
    await finishJob(pg.db, name, expired, { outcome: 'failed', failures: 1 });
    expect(await latest()).toEqual(replacement);
    expect(await requestRetry(pg.db, name, expired)).toBe('refused');
    await finishJob(pg.db, name, first, { outcome: 'worked', failures: 0 });
    expect(await latest()).toMatchObject({ runId: first, retryRunId: null, outcome: 'worked' });
  },
);

it.skipIf(!url).each([
  { outcome: 'partly', winner: 'finish' },
  { outcome: 'failed', winner: 'finish' },
  { outcome: 'partly', winner: 'claim' },
  { outcome: 'failed', winner: 'claim' },
] as const)(
  'settles a pending retry when a late $outcome result races the claim and $winner wins',
  async ({ outcome, winner }) => {
    const name = 'notifications';
    try {
      const original = await staleRetry(name);
      const finish = (db: Database) => finishJob(db, name, original, { outcome, failures: 2 });
      const claim = (db: Database) => startJob(db, name, true);
      const runId =
        winner === 'finish'
          ? (await firstWhileBlocked(finish, () => claim(pg.db))).second
          : (await firstWhileBlocked(claim, () => finish(pg.db))).first;
      const row = (await readJobs(pg.db)).find((job) => job.name === name);
      if (winner === 'finish' && outcome === 'partly') {
        expect(runId).toBeNull();
        expect(row).toMatchObject({ runId: original, retryRunId: null, outcome, failures: 2 });
      } else {
        expect(runId).toEqual(expect.any(String));
        expect(runId).not.toBe(original);
        expect(row).toMatchObject({
          runId,
          retryRunId: original,
          outcome: 'running',
          failures: 0,
          finishedAt: null,
        });
      }
      expect(await requestRetry(pg.db, name, original)).toBe('refused');
      expect(await claim(pg.db)).toBeNull();
    } finally {
      await pg.db.delete(backgroundJobs).where(eq(backgroundJobs.name, name));
    }
  },
);

async function heartbeatOf(db: Database, name: JobName) {
  const [row] = await db
    .select({ heartbeat: sql<string>`${backgroundJobs.heartbeatAt}::text` })
    .from(backgroundJobs)
    .where(eq(backgroundJobs.name, name));
  return row?.heartbeat;
}

const recoveries = [
  {
    recovery: 'heartbeat',
    recoveryJob: 'company-import',
    claimJob: 'next-courses',
    outcome: 'running',
    recover: heartbeatJob,
  },
  {
    recovery: 'finish',
    recoveryJob: 'connector-sync',
    claimJob: 'overdue-moves',
    outcome: 'worked',
    recover: (db: Database, name: JobName, run: string) =>
      finishJob(db, name, run, { outcome: 'worked', failures: 0 }),
  },
] as const;

it.skipIf(!url).each(recoveries)(
  'a $recovery that wins the row cancels the waiting claim',
  async ({ recoveryJob: name, outcome, recover }) => {
    const run = await staleRetry(name);
    await expect(
      firstWhileBlocked(
        (db) => recover(db, name, run),
        () => startJob(pg.db, name, true),
      ),
    ).resolves.toMatchObject({ second: null });
    expect(await readJobs(pg.db)).toContainEqual(
      expect.objectContaining({ name, runId: run, retryRunId: null, outcome, stopped: false }),
    );
  },
);

it.skipIf(!url).each(recoveries)(
  'a retry claim that wins the row survives the waiting $recovery',
  async ({ claimJob: name, recover }) => {
    const original = await staleRetry(name);
    const { first: claim } = await firstWhileBlocked(
      async (db) => {
        const runId = await startJob(db, name, true);
        return { runId, heartbeat: await heartbeatOf(db, name) };
      },
      () => recover(pg.db, name, original),
    );
    expect(claim.runId).toEqual(expect.any(String));
    expect(claim.heartbeat).toEqual(expect.any(String));
    expect(claim.runId).not.toBe(original);
    expect(await readJobs(pg.db)).toContainEqual(
      expect.objectContaining({
        name,
        runId: claim.runId,
        retryRunId: original,
        outcome: 'running',
        finishedAt: null,
        stopped: false,
      }),
    );
    expect(await heartbeatOf(pg.db, name)).toBe(claim.heartbeat);
    expect(await startJob(pg.db, name, true)).toBeNull();
  },
);
