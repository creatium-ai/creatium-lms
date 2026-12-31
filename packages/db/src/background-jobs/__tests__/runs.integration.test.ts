import { expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { openTestDb } from '../../__tests__/test-db.js';
import { backgroundJobs } from '../../schema/background-jobs.js';
import type { Database } from '../../sign-in.js';
import { runJobs } from '../cli.js';
import { finishJob, heartbeatJob, readJobs, requestRetry, startJob } from '../index.js';

it('keeps the latest run and consumes a retry once', async () => {
  const { db: testDb, close } = await openTestDb();
  const db = testDb as unknown as Database;
  try {
    const first = await startJob(db, 'mail');
    const second = await startJob(db, 'mail');
    if (!first || !second) {
      throw new Error('Scheduled job did not start');
    }
    await finishJob(db, 'mail', second, { outcome: 'failed', failures: 1 });
    await finishJob(db, 'mail', first, { outcome: 'worked', failures: 0 });
    expect(await readJobs(db)).toMatchObject([
      { name: 'mail', runId: second, outcome: 'failed', lastSuccess: expect.any(Date) },
    ]);
    expect(await requestRetry(db, 'mail', first)).toBe('refused');
    expect(await requestRetry(db, 'mail', second)).toBe('requested');
    expect(await requestRetry(db, 'mail', second)).toBe('already_requested');
    const retried = await startJob(db, 'mail', true);
    expect(retried).not.toBeNull();
    expect(await startJob(db, 'mail', true)).toBeNull();
  } finally {
    await close();
  }
});

it.each(['heartbeat', 'finish'])(
  'cancels a stale retry when the original run recovers by %s',
  async (by) => {
    const { db: testDb, close } = await openTestDb();
    const db = testDb as unknown as Database;
    try {
      const run = await startJob(db, 'mail');
      if (!run) {
        throw new Error('Scheduled job did not start');
      }
      await db
        .update(backgroundJobs)
        .set({ heartbeatAt: sql`clock_timestamp() - interval '3 minutes'` })
        .where(eq(backgroundJobs.name, 'mail'));
      expect(await requestRetry(db, 'mail', run)).toBe('requested');
      if (by === 'heartbeat') {
        await heartbeatJob(db, 'mail', run);
      } else {
        await finishJob(db, 'mail', run, { outcome: 'worked', failures: 0 });
      }
      expect(await startJob(db, 'mail', true)).toBeNull();
      expect(await readJobs(db)).toMatchObject([{ runId: run, retryRunId: null }]);
    } finally {
      await close();
    }
  },
);

it('recognises a pending retry when the operator uses uppercase UUID letters', async () => {
  const { db: testDb, close } = await openTestDb();
  const db = testDb as unknown as Database;
  const output: string[] = [];
  const run = 'abcdef12-3456-4789-abcd-000000000001';
  const operator = {
    env: { DATABASE_URL: 'postgresql://127.0.0.1/test' },
    out: (line: string) => output.push(line),
    readFile: () => undefined,
    connect: () => ({ db, close: async () => undefined }),
  };
  try {
    await startJob(db, 'mail');
    await db.update(backgroundJobs).set({ runId: run }).where(eq(backgroundJobs.name, 'mail'));
    await finishJob(db, 'mail', run, { outcome: 'failed', failures: 1 });
    const retry = () => runJobs(['retry', 'mail', run.toUpperCase()], operator);
    expect(await retry()).toBe(0);
    expect(await retry()).toBe(0);
    expect(output).toEqual(['requested', 'already_requested']);
    expect(await startJob(db, 'mail', true)).not.toBeNull();
    expect(await startJob(db, 'mail', true)).toBeNull();
    expect(await retry()).toBe(1);
    expect(output.at(-1)).toBe('refused');
  } finally {
    await close();
  }
});
