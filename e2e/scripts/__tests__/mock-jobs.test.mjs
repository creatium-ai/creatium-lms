import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JOB_ROUTES } from '../../mock-api/jobs.ts';

test('the mock keeps a failed sample course run with its worker off', () => {
  const state = {};
  const list = JOB_ROUTES.find(({ method }) => method === 'GET');
  const retry = JOB_ROUTES.find(({ method }) => method === 'POST');
  const { items } = list.run({ state }).body;
  const sample = items.find(({ job }) => job === 'ready-made-courses');
  assert.equal(sample.outcome, 'failed');
  assert.equal(sample.turnedOff, true);
  assert.equal(sample.canRetry, false);
  const body = { runId: sample.runId };
  const result = retry.run({ state, body }, [sample.job]);
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'job_changed');
  assert.equal(sample.retryRequested, false);
});
