import { afterAll, beforeAll, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { finishJob, readJobs, requestRetry, startJob } from '../index.js';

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
