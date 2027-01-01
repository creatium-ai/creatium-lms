import { BackgroundJobs } from '@open-lms/contracts';
import { finishJob, readJobs, schema, startJob } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { expect, it, vi } from 'vitest';
import { openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import { jobSchedule } from '../../jobs/track.js';

const job = 'course-previews';
const path = '/admin/jobs';
const minute = 60_000;

async function requestTwice(world: RealWorld) {
  const { db } = world;
  // Operator controls are only available on a single-company installation.
  await db.delete(schema.organisations).where(eq(schema.organisations.id, world.otherOrg));
  const admin = await world.actor(['it_admin']);
  const runId = await startJob(db, job);
  if (!runId) {
    throw new Error('Expected an initial job run');
  }
  await finishJob(db, job, runId, { outcome: 'failed', failures: 1 });
  const retry = () => admin.call('post', `${path}/${job}/retry`, { runId });
  const replies = await Promise.all([retry(), retry()]);
  expect(replies.map((reply) => reply.status)).toEqual([200, 200]);
  expect(replies.map((reply) => reply.body.result).sort()).toEqual([
    'already_requested',
    'requested',
  ]);
  expect(await readJobs(db)).toMatchObject([{ runId, retryRunId: runId }]);
  return { admin, runId, retry };
}

async function consumeOnce(
  world: RealWorld,
  { runId, retry }: Awaited<ReturnType<typeof requestTwice>>,
) {
  const connect = () => world.real.pool.connect();
  const clients: Awaited<ReturnType<typeof connect>>[] = [];
  const stops: ReturnType<typeof jobSchedule>[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const work = vi.fn(() => gate);
  const log = vi.fn();
  try {
    clients.push(await connect());
    clients.push(await connect());
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    for (const client of clients) {
      const db = drizzle(client, { schema });
      stops.push(jobSchedule({ db, name: job, log, work, everyMs: 15 * minute, immediate: false }));
    }
    await vi.advanceTimersByTimeAsync(minute);
    // Queue behind both claims while the winning worker is still inside the work callback.
    await Promise.all(clients.map((client) => client.query('select 1')));
    expect(work).toHaveBeenCalledTimes(1);
    const [active] = await readJobs(world.db);
    expect(active).toMatchObject({ outcome: 'running', retryRunId: runId });
    expect(active.runId).not.toBe(runId);
    expect((await retry()).status).toBe(409);
    release();
    await expect
      .poll(() => readJobs(world.db), { timeout: 10_000 })
      .toMatchObject([
        {
          runId: active.runId,
          outcome: 'worked',
          retryRunId: null,
          failures: 0,
          lastSuccess: expect.any(Date),
        },
      ]);
    await vi.advanceTimersByTimeAsync(minute);
  } finally {
    release();
    await Promise.allSettled(stops.map((stop) => stop()));
    vi.useRealTimers();
    for (const client of clients) {
      client.release();
    }
  }
  expect(work).toHaveBeenCalledTimes(1);
  expect(log).not.toHaveBeenCalled();
}

it.skipIf(!POSTGRES_URL)(
  'consumes duplicate operator retries once across two scheduled workers',
  async () => {
    const world = await openRealWorld('operator_retry', { jobWorkers: new Set([job]) });
    try {
      vi.stubEnv('COMPANY_SIGN_UP', 'false');
      const request = await requestTwice(world);
      await consumeOnce(world, request);
      const response = await request.admin.call('get', path);
      expect(response.status).toBe(200);
      const item = BackgroundJobs.parse(response.body).items.find((entry) => entry.job === job);
      expect(item).toMatchObject({ outcome: 'worked', canRetry: false, retryRequested: false });
      expect(await world.db.select().from(schema.auditEvents)).toMatchObject([
        {
          actorId: request.admin.id,
          targetId: world.org,
          action: 'background_job.retry_requested',
          details: { job },
        },
      ]);
    } finally {
      vi.unstubAllEnvs();
      await world.close();
    }
  },
);
