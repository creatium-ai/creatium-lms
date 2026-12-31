import { expect, it } from 'vitest';
import { BackgroundJob, JobRetryBody } from '../background-jobs.js';

const runId = crypto.randomUUID();
const job = {
  job: 'mail',
  name: 'Course emails',
  runId,
  outcome: 'failed',
  startedAt: new Date().toISOString(),
  finishedAt: null,
  lastSuccess: null,
  failures: 1,
  canRetry: true,
  retryRequested: false,
  errorCode: 'work_failed',
};

it('allows only the run ID in a retry request', () => {
  expect(JobRetryBody.parse({ runId })).toEqual({ runId });
  for (const body of [{}, { runId: 'wrong' }, { runId, force: true }]) {
    expect(JobRetryBody.safeParse(body).success).toBe(false);
  }
});

it('rejects extra fields, arbitrary job names and private text in place of a category', () => {
  expect(BackgroundJob.parse(job)).toEqual(job);
  const email = 'secret@example.test';
  for (const extra of [{ email }, { name: email }, { job: email }, { errorCode: email }]) {
    expect(BackgroundJob.safeParse({ ...job, ...extra }).success).toBe(false);
  }
});
