import { expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { openTestDb } from '../../__tests__/test-db.js';
import { backgroundJobs } from '../../schema/background-jobs.js';
import type { Database } from '../../sign-in.js';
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
