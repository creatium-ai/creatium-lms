import request from 'supertest';
import { expect, it } from 'vitest';
import { JobKey } from '@open-lms/contracts';
import { JOB_NAMES } from '@open-lms/db';
import { testApp } from '../../__tests__/test-app.js';
import { describeJobs } from '../../jobs/list.js';
import { registerJobRoutes } from '../jobs.js';

const running = 'running';
const failed = 'failed';
const workers = new Set(JOB_NAMES);
const runId = crypto.randomUUID();
const startedAt = new Date();
const row = {
  name: 'mail',
  runId,
  startedAt,
  heartbeatAt: startedAt,
  finishedAt: null,
  lastSuccess: null,
  retryRunId: null,
  failures: 0,
  errorCode: null,
  stopped: false,
};

it('lists exactly the known jobs, even on a new install', () => {
  const list = describeJobs([], workers);
  expect(list.map(({ job }) => job)).toEqual(JOB_NAMES);
  expect(JobKey.options).toEqual(JOB_NAMES);
  expect(list.every((item) => item.outcome === 'never' && !item.canRetry)).toBe(true);
});

it.each([
  ['worked', false, 'worked', false],
  [running, false, running, false],
  [running, true, 'stopped', true],
  [failed, false, failed, true],
  ['partly', false, failed, false],
] as const)('describes %s with stopped=%s', (outcome, stopped, shown, canRetry) => {
  const items = describeJobs([{ ...row, outcome, stopped }], workers);
  expect(items.find(({ job }) => job === row.name)).toMatchObject({
    outcome: shown,
    canRetry,
    retryRequested: false,
    startedAt: startedAt.toISOString(),
  });
});

it('refuses both routes before reading a body or opening the database', async () => {
  const { app } = testApp((api) =>
    registerJobRoutes(api, () => {
      throw new Error('Unexpected database access');
    }),
  );
  await request(app).get('/admin/jobs').expect(403);
  await request(app).post('/admin/jobs/mail/retry').send({}).expect(403);
});
