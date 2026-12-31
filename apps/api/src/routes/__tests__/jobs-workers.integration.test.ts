import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { BackgroundJobs } from '@open-lms/contracts';
import { finishJob, readJobs, schema, startJob, type JobName } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { allAudit, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';
import type { Principal } from '../../auth/principal.js';

const path = '/admin/jobs';
const samples = 'ready-made-courses';
const imports = 'company-import';
const conflict = 'job_changed';
const off = { turnedOff: true, canRetry: false, retryRequested: false };
let t: OpenTestDb;
let admin: Principal;

beforeAll(async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  t = await openTestDb();
  admin = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
});
beforeEach(async () => {
  await t.db.delete(schema.backgroundJobs);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await t.close();
});

async function failed(job: JobName, jobWorkers?: Set<JobName>) {
  const runId = await startJob(t.db, job);
  await finishJob(t.db, job, runId, { outcome: 'failed', failures: 1 });
  const api = request(createApp({ db: t.db, authenticate: signedInAs(admin), jobWorkers }));
  const list = async () => BackgroundJobs.parse((await api.get(path).expect(200)).body).items;
  const item = async () => (await list()).find((row) => row.job === job);
  const retry = () => api.post(path + '/' + job + '/retry').send({ runId });
  return { list, item, retry };
}

it('defaults to no workers when the app gets no set', async () => {
  const { list, retry } = await failed('mail');
  for (const row of await list()) {
    expect(row).toMatchObject(off);
  }
  expect((await retry().expect(409)).body.error.code).toBe(conflict);
});

it('refuses an import with no move without calling it blocked or off', async () => {
  const audit = await allAudit(t);
  const { item, retry } = await failed(imports, new Set([imports]));
  const row = await item();
  expect(row).toMatchObject({ canRetry: false, retryRequested: false });
  expect(row?.importBlocked).toBeUndefined();
  expect(row?.turnedOff).toBeUndefined();
  expect((await retry().expect(409)).body.error.code).toBe(conflict);
  expect(await readJobs(t.db)).toMatchObject([{ retryRunId: null }]);
  expect(await allAudit(t)).toEqual(audit);
});

it('checks the live worker set for both requests and hides stale promises', async () => {
  const workers = new Set<JobName>(['mail']);
  const { item, retry } = await failed(samples, workers);
  expect(await item()).toMatchObject({ ...off, outcome: 'failed' });
  expect((await retry().expect(409)).body.error.code).toBe(conflict);
  workers.add(samples);
  expect(await item()).toMatchObject({ canRetry: true });
  await retry().expect(200);
  workers.delete(samples);
  expect(await item()).toMatchObject(off);
  await retry().expect(409);
});
