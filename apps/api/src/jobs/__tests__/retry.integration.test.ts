import { finishJob, readJobs, requestRetry, startJob } from '@open-lms/db';
import { openTestDb } from '@open-lms/db/testing';
import { expect, it, vi } from 'vitest';
import { jobSchedule } from '../track.js';

const JOB = 'course-previews';
const MINUTE = 60_000;

it('records a thrown retry as failed and can retry its new run ID', async () => {
  const { db, close } = await openTestDb();
  const work = vi
    .fn(async () => ({ succeeded: 1, failed: 0 }))
    .mockRejectedValueOnce(new Error('Synthetic worker failure'));
  const log = vi.fn();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const stop = jobSchedule({ db, name: JOB, log, work, everyMs: 15 * MINUTE, immediate: false });
  const latest = async () => (await readJobs(db))[0];

  try {
    const original = await startJob(db, JOB);
    if (!original) {
      throw new Error('Expected an original job run');
    }
    await finishJob(db, JOB, original, { outcome: 'failed', failures: 1 });
    expect(await requestRetry(db, JOB, original)).toBe('requested');

    await vi.advanceTimersByTimeAsync(MINUTE);
    await expect.poll(latest).toMatchObject({
      retryRunId: original,
      outcome: 'failed',
      failures: 1,
      errorCode: 'work_failed',
      finishedAt: expect.any(Date),
      lastSuccess: null,
    });
    await expect
      .poll(() => log.mock.calls)
      .toContainEqual([{ level: 'error', msg: 'background job did not finish', job: JOB }]);
    expect(work).toHaveBeenCalledTimes(1);
    const failed = await latest();
    expect(failed.runId).not.toBe(original);
    expect(await requestRetry(db, JOB, original)).toBe('refused');
    expect(await requestRetry(db, JOB, failed.runId)).toBe('requested');
    expect(await requestRetry(db, JOB, failed.runId)).toBe('already_requested');

    await vi.advanceTimersByTimeAsync(MINUTE);
    await expect.poll(latest).toMatchObject({
      outcome: 'worked',
      failures: 0,
      errorCode: null,
      retryRunId: null,
      lastSuccess: expect.any(Date),
    });
    expect((await latest()).runId).not.toBe(failed.runId);
    expect(work).toHaveBeenCalledTimes(2);
  } finally {
    await stop();
    vi.useRealTimers();
    await close();
  }
});
