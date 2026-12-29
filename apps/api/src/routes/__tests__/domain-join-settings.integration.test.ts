import { Resolver } from 'node:dns/promises';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { DomainJoinSettings, ErrorBody } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { ApiError } from '../../errors.js';
import { buildApiDocument } from '../../openapi/document.js';
import { registerDomainJoinSettings } from '../domain-join-settings.js';

const path = '/admin/domain-join';
const empty = { enabled: false, version: 0, domains: [] };
let t: OpenTestDb;
let serial = 0;
const records = new Map<string, string[][]>();
beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(() => {
  records.clear();
  vi.spyOn(Resolver.prototype, 'resolveTxt').mockImplementation(async (host) => {
    const data = records.get(host);
    if (!data) {
      throw new Error('No record');
    }
    return data;
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => t.close());

const register =
  (available = true) =>
  (api: Parameters<typeof registerDomainJoinSettings>[0]) =>
    registerDomainJoinSettings(
      api,
      () => t.db,
      async () => available,
    );

async function company() {
  const [{ id }] = await t.db
    .insert(schema.organisations)
    .values({ name: 'School', slug: 'local-' + ++serial })
    .returning();
  const admin = await seedPrincipal(t, id, 'admin');
  const open = (on: boolean) => testApp(register(on), signedInAs(admin)).app;
  const get = async (on = true) =>
    DomainJoinSettings.parse((await localRequest(open(on), 'get', path)).body);
  const save = (body: object, on = true) => localRequest(open(on), 'patch', path, body);
  const { proof } = await get();
  return { id, admin, proof, get, save };
}

it('requires platform.manage on both documented routes', async () => {
  const { id } = await company();
  const manager = await seedPrincipal(t, id, 'manager');
  const signedOut = testApp(register(), async () => {
    throw new ApiError('unauthenticated', 'Sign in');
  });
  const ordinary = testApp(register(), signedInAs(manager));
  const { document, problems } = buildApiDocument(ordinary.api.routes);
  expect(problems).toEqual([]);
  expect(Object.keys(document.paths[path]).sort()).toEqual(['get', 'patch']);
  expect(document.paths[path].patch.responses).toMatchObject({
    '409': {
      'x-error-codes': expect.arrayContaining(['conflict', 'move_finishing', 'move_waiting']),
    },
    '429': { 'x-error-codes': ['too_many_requests'] },
  });
  for (const method of ['get', 'patch']) {
    expect((await localRequest(signedOut.app, method, path)).status).toBe(401);
    expect((await localRequest(ordinary.app, method, path)).status).toBe(403);
  }
});

it('rejects malformed, duplicate, oversized, public or cross-company settings without a write', async () => {
  const { id, save, get, proof } = await company();
  const other = await company();
  expect(await get()).toEqual({ ...empty, proof, available: true });
  expect(proof).not.toBe(other.proof);
  for (const patch of [
    { organisationId: other.id },
    { proof: other.proof },
    { enabled: true },
    { domains: ['*.example.test'] },
    { domains: ['school.test', 'School.test'] },
    { domains: ['Gmail.COM'] },
    { domains: ['x'.repeat(254)] },
    { domains: Array.from({ length: 11 }, (_, i) => i + '.test') },
  ]) {
    expect((await save({ ...empty, ...patch })).status).toBe(400);
  }
  expect(await auditAbout(t, id)).toHaveLength(0);
});

it('requires proof for each new name and on re-enabling, and can always turn joining off', async () => {
  const { proof, get, save, id } = await company();
  const host = '_lms-join.xn--bcher-kva.example';
  const change = { ...empty, enabled: true, domains: ['BÜCHER.example'] };
  expect((await get(false)).available).toBe(false);
  expect((await save(change, false)).status).toBe(409);
  const missing = await save(change);
  expect(missing.status).toBe(400);
  expect(ErrorBody.parse(missing.body).error.details?.[0].path).toBe('body.dns');
  records.set(host, [[proof + '-extra']]);
  expect((await save(change)).status).toBe(400);
  records.set(host, [['prefix'], [proof.slice(0, 8), proof.slice(8)]]);
  const saved = await save(change);
  expect(saved.status).toBe(200);
  expect(saved.body).toEqual({
    ...change,
    proof,
    available: true,
    version: 1,
    domains: ['xn--bcher-kva.example'],
  });
  expect(
    (await save({ ...change, version: 1, domains: [...change.domains, 'new.test'] })).status,
  ).toBe(400);
  records.clear();
  expect((await save({ ...change, enabled: false, version: 1 }, false)).status).toBe(200);
  expect((await save({ ...change, version: 2 })).status).toBe(400);
  expect((await save({ ...change, version: 1 })).status).toBe(409);
  expect(await get()).toMatchObject({ enabled: false, version: 2 });
  expect(await auditAbout(t, id)).toHaveLength(2);
});

it('keeps companies separate and gives the same verified domain to only one concurrent claimant', async () => {
  const a = await company();
  const b = await company();
  const host = '_lms-join.shared.test';
  const body = { ...empty, domains: ['shared.test'], enabled: true };
  records.set(host, [[a.proof]]);
  expect((await b.save(body)).status).toBe(400);
  records.set(host, [[a.proof], [b.proof]]);
  const answers = await Promise.all([a.save(body), b.save(body)]);
  expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
  const conflict = answers.find((r) => r.status === 409)!;
  expect(ErrorBody.parse(conflict.body).error.details?.[0].path).toBe('body.domains');
  const winner = answers[0].status === 200 ? a : b;
  const other = winner === a ? b : a;
  expect(JSON.stringify(conflict.body)).not.toContain(winner.id);
  expect(await other.get()).toEqual({ ...empty, proof: other.proof, available: true });
  expect((await winner.get()).domains).toEqual(body.domains);
  expect(await auditAbout(t, other.id)).toHaveLength(0);
});

it('limits DNS checks per company without blocking an admin from disabling joining', async () => {
  const { admin, proof, get } = await company();
  const server = testApp(register(), signedInAs(admin)).app;
  const save = (body: object) => localRequest(server, 'patch', path, body);
  records.set('_lms-join.budget.test', [[proof]]);
  const active = { ...empty, enabled: true, domains: ['budget.test'] };
  expect((await save(active)).status).toBe(200);
  const add = { ...active, domains: ['budget.test', 'extra.test'], version: 1 };
  for (let i = 0; i < 9; i++) {
    expect((await save(add)).status).toBe(400);
  }
  const refused = await save(add);
  expect(refused.status).toBe(429);
  expect(refused.headers['retry-after']).toBeDefined();
  expect((await save({ ...active, enabled: false, version: 1 })).status).toBe(200);
  expect(await get()).toMatchObject({ enabled: false, version: 2, domains: ['budget.test'] });
});
