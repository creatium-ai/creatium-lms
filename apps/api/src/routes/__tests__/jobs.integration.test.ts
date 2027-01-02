import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { BackgroundJobs } from '@open-lms/contracts';
import { finishJob, heartbeatJob, readJobs, schema, startArrival, startJob } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { allAudit, seedPrincipal } from '../../__tests__/people.js';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import type { Principal } from '../../auth/principal.js';
import { registerJobRoutes } from '../jobs.js';

const path = '/admin/jobs';
const mail = 'mail';
const failed = 'failed';
const worked = 'worked';
const running = 'running';
const jobs = schema.backgroundJobs;
const runId = crypto.randomUUID();
const startedAt = new Date(Date.now() - 300_000);
const base = { name: mail, runId, startedAt, heartbeatAt: startedAt, failures: 0 };
const changed = 'job_changed';
const imports = 'company-import';
const signUp = 'COMPANY_SIGN_UP';
let t: OpenTestDb;
let admin: Principal;
const workers = new Set([mail, imports] as const);
const api = (as = admin) =>
  request(testApp((routes) => registerJobRoutes(routes, () => t.db, workers), signedInAs(as)).app);
const retry = (body: object = { runId }, job = mail) =>
  api()
    .post(path + '/' + job + '/retry')
    .send(body);
const list = async () => BackgroundJobs.parse((await api().get(path).expect(200)).body).items;
const current = async () => (await list()).find((item) => item.job === mail);

beforeAll(async () => {
  vi.stubEnv(signUp, 'false');
  t = await openTestDb();
});
beforeEach(async () => {
  await t.db.delete(jobs);
  await t.db.delete(schema.organisations);
  admin = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await t.close();
});

it('the list and the check are read together', async () => {
  const transaction = t.db.transaction.bind(t.db);
  const snapshot = vi.spyOn(t.db, 'transaction').mockImplementationOnce(async (read, config) => {
    await seedOrganisation(t.db);
    return transaction(read, config);
  });
  try {
    await api().get(path).expect(403);
    expect(snapshot).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
  } finally {
    snapshot.mockRestore();
  }
});

it('refuses an admin whose company is gone', async () => {
  await t.db.delete(schema.organisations);
  await seedOrganisation(t.db);
  await api().get(path).expect(403);
});

it('refuses a blocked import until the admin resumes it', async () => {
  await t.db.insert(jobs).values({ ...base, name: imports, outcome: failed });
  await t.db.insert(schema.companyArrivals).values({
    organisationId: admin.organisationId,
    adminId: admin.id,
    origin: 'https://old.example.test',
    company: 'Test',
    sealedKey: 'sealed',
    sealedWith: 'key',
    counts: {},
    files: 0,
    bytes: 0,
    step: 'copying',
    trouble: 'broken',
  });
  const item = async () => (await list()).find((row) => row.job === imports);
  expect(await item()).toMatchObject({ importBlocked: true, canRetry: false });
  expect((await retry({ runId }, imports).expect(409)).body.error.code).toBe(changed);
  expect(await allAudit(t)).toEqual([]);
  expect(await startArrival(t.db, admin.organisationId)).toBe(true);
  expect(await item()).toMatchObject({ canRetry: true });
  await retry({ runId }, imports).expect(200);
});

it('lists all outcomes and excludes private error text, unknown rows and unrelated IDs', async () => {
  const secret = 'private@example.test';
  const lastSuccess = new Date(startedAt.getTime() - 1000);
  const finishedAt = new Date();
  const errorCode = [secret, admin.id, admin.organisationId].join(' ');
  await t.db.insert(jobs).values([
    { ...base, outcome: failed, errorCode, failures: 3, lastSuccess, finishedAt },
    { ...base, name: 'old-mail', outcome: worked, lastSuccess },
    { ...base, name: 'lesson-pages', outcome: running, heartbeatAt: finishedAt },
    { ...base, name: 'video-files', outcome: running },
    { ...base, name: secret, outcome: failed },
  ]);
  const response = await api().get(path).expect(200);
  for (const privateText of [secret, admin.id, admin.organisationId]) {
    expect(response.text).not.toContain(privateText);
  }
  const items = BackgroundJobs.parse(response.body).items;
  const outcomes = Object.fromEntries(items.map((item) => [item.job, item.outcome]));
  expect(outcomes).toMatchObject({
    'old-mail': worked,
    'lesson-pages': running,
    'video-files': 'stopped',
    notifications: 'never',
  });
  expect(await current()).toEqual({
    job: mail,
    name: 'Outgoing email',
    outcome: failed,
    runId,
    failures: 3,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    lastSuccess: lastSuccess.toISOString(),
    errorCode: 'work_failed',
    canRetry: true,
    retryRequested: false,
  });
});

it('requests one retry for a failed run and audits only the first request', async () => {
  await t.db.insert(jobs).values({ ...base, outcome: failed });
  expect((await retry().expect(200)).body.result).toBe('requested');
  expect((await retry().expect(200)).body.result).toBe('already_requested');
  expect(await current()).toMatchObject({ canRetry: false, retryRequested: true });
  expect(await allAudit(t)).toMatchObject([
    {
      actorId: admin.id,
      targetId: admin.organisationId,
      action: 'background_job.retry_requested',
      details: { job: mail },
    },
  ]);
});

it('rolls back a retry when its audit fails and accepts it once after recovery', async () => {
  await t.db.insert(jobs).values({ ...base, outcome: failed });
  const before = await readJobs(t.db);
  await t.db.execute(sql`alter table audit_events add constraint refuse_retry_audit
    check (action <> 'background_job.retry_requested') not valid`);
  try {
    const response = await retry().expect(500);
    expect(response.body.error.code).toBe('internal');
    expect(response.text).not.toContain('refuse_retry_audit');
    expect(await readJobs(t.db)).toEqual(before);
    expect(await allAudit(t)).toEqual([]);
  } finally {
    await t.db.execute(sql`alter table audit_events drop constraint refuse_retry_audit`);
  }

  expect((await retry().expect(200)).body.result).toBe('requested');
  expect((await retry().expect(200)).body.result).toBe('already_requested');
  expect(await readJobs(t.db)).toMatchObject([{ runId, retryRunId: runId }]);
  expect(await allAudit(t)).toMatchObject([{ action: 'background_job.retry_requested' }]);
});

it('clears a stopped run request on recovery and refuses another', async () => {
  await t.db.insert(jobs).values({ ...base, outcome: running });
  expect(await current()).toMatchObject({ canRetry: true });
  await retry().expect(200);
  await heartbeatJob(t.db, mail, runId);
  expect(await current()).toMatchObject({ canRetry: false, retryRequested: false });
  expect((await retry().expect(409)).body.error.code).toBe(changed);
});

it('never substitutes a new failed run for the one seen', async () => {
  await t.db.insert(jobs).values({ ...base, outcome: failed });
  const seen = await current();
  const next = await startJob(t.db, mail);
  await finishJob(t.db, mail, next, { outcome: failed, failures: 1 });
  expect((await retry({ runId: seen?.runId }).expect(409)).body.error.code).toBe(changed);
  expect(await readJobs(t.db)).toMatchObject([{ runId: next, retryRunId: null }]);
  expect(await allAudit(t)).toEqual([]);
});

it.each([worked, 'partly'] as const)('does not retry a run with outcome %s', async (outcome) => {
  await t.db.insert(jobs).values({ ...base, outcome });
  expect(await current()).toMatchObject({ canRetry: false });
  await retry().expect(409);
});

it('distinguishes unknown jobs, missing runs and bad input', async () => {
  await retry({ runId }, 'other').expect(400);
  await retry().expect(409);
  await retry({}).expect(400);
  await retry({ runId: 'wrong' }).expect(400);
  await retry({ runId, organisationId: admin.organisationId }).expect(400);
});

it('checks permission, company sign-up and shared installs on both routes', async () => {
  await t.db.insert(jobs).values({ ...base, outcome: failed });
  const before = await readJobs(t.db);
  const refused = async (as: Principal) => {
    await api(as).get(path).expect(403);
    await api(as)
      .post(path + '/mail/retry')
      .send({ runId })
      .expect(403);
    expect(await readJobs(t.db)).toEqual(before);
    expect(await allAudit(t)).toEqual([]);
  };
  await refused(PERSON);
  vi.stubEnv(signUp, 'true');
  await refused(admin);
  vi.stubEnv(signUp, 'false');
  expect(await current()).toMatchObject({ runId, canRetry: true });
  await seedOrganisation(t.db);
  await refused(admin);
});
