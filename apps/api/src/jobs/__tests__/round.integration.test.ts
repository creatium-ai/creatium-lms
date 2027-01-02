import { readJobs, type JobName } from '@open-lms/db';
import { openTestDb } from '@open-lms/db/testing';
import type * as Logger from '@open-lms/logger';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { trackJob } from '../track.js';

const traced = vi.hoisted(() => vi.fn());
vi.mock('@open-lms/logger', async (original) => {
  const logger = await original<typeof Logger>();
  return {
    ...logger,
    tracedWork: (work: Parameters<typeof logger.tracedWork>[0]) =>
      logger.tracedWork({
        ...work,
        describe: (result) => {
          const ended = work.describe(result);
          traced(work.name, ended);
          return ended;
        },
      }),
  };
});

let t: Awaited<ReturnType<typeof openTestDb>>;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it.each<[JobName, { succeeded: number; failed: number }, string, boolean]>([
  ['mail', { succeeded: 2, failed: 0 }, 'worked', false],
  ['old-mail', { succeeded: 2, failed: 1 }, 'partly', false],
  ['notifications', { succeeded: 0, failed: 3 }, 'failed', true],
])(
  'says the same of a round of %s as the page for admins',
  async (name, counts, outcome, failed) => {
    await trackJob(t.db, name, vi.fn())(async () => counts);

    const row = (await readJobs(t.db)).find((job) => job.name === name);
    expect(row).toMatchObject({ outcome, failures: counts.failed });
    expect(traced).toHaveBeenLastCalledWith(`job ${name}`, {
      failed,
      attributes: { 'open_lms.job.outcome': outcome, 'open_lms.job.failures': counts.failed },
    });
  },
);

it('makes no span for a round that another server has', async () => {
  traced.mockClear();
  const work = vi.fn();
  // Nobody asked for a retry, so there is nothing to claim.
  await expect(trackJob(t.db, 'mail', vi.fn())(work, true)).resolves.toBe(false);
  expect(traced).not.toHaveBeenCalled();
});
