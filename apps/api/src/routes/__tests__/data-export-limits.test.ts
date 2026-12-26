import { afterAll, beforeAll, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { auditAbout, seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerDataExportRoutes } from '../data-export.js';

const MINE = '/me/data-export';
let t: OpenTestDb;
let admin: Principal;
let learner: Principal;
let another: Principal;
let third: Principal;

beforeAll(async () => {
  t = await openTestDb();
  const company = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, company, 'admin');
  learner = await seedPrincipal(t, company);
  another = await seedPrincipal(t, await seedOrganisation(t.db));
  third = await seedPrincipal(t, await seedOrganisation(t.db));
});
afterAll(() => t.close());

function server() {
  const callers: Principal[] = [];
  const { app } = testApp(
    (api) => registerDataExportRoutes(api, () => t.db),
    (req) => {
      if (req.get('disconnect')) {
        req.res?.destroy();
      }
      return Promise.resolve(callers[Number(req.get('caller'))]);
    },
  );
  return (who: Principal, path = MINE, disconnect = false) =>
    localRequest(app, 'get', path, undefined, {
      caller: String(callers.push(who) - 1),
      ...(disconnect ? { disconnect: 'yes' } : {}),
    });
}

it('makes one file at a time for a company, and leaves the other place to others', async () => {
  const ask = server();
  const [own, other, independent] = await Promise.all([
    ask(admin),
    ask(admin, `/people/${learner.id}/data-export`),
    ask(another),
  ]);
  expect([own.status, other.status, independent.status]).toEqual([200, 429, 200]);
  expect(ErrorBody.parse(other.body).error.message).toMatch(/at once.*try again/i);
  expect((await ask(admin)).status).toBe(200);
});

it('does not count tries turned away while two other files are being made', async () => {
  const ask = server();
  const [first, second, ...busy] = await Promise.all([
    ask(admin),
    ask(third),
    ...Array.from({ length: 10 }, () => ask(another)),
  ]);
  expect([first.status, second.status]).toEqual([200, 200]);
  for (const reply of busy) {
    expect(reply.status).toBe(429);
    expect(reply.headers['retry-after']).toBeUndefined();
  }
  for (let made = 0; made < 10; made += 1) {
    expect((await ask(another)).status).toBe(200);
  }
  const limited = await ask(another);
  expect(limited.status).toBe(429);
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(800);
});

it('checks the same user id in another company independently and frees the place on failure', async () => {
  const ask = server();
  const elsewhere = { ...admin, organisationId: another.organisationId };
  const [here, there] = await Promise.all([ask(admin), ask(elsewhere)]);
  // The user is not in the other company, so the database refuses the request.
  expect([here.status, there.status]).toEqual([200, 403]);
  expect((await ask(elsewhere)).status).toBe(403);
});

it('frees the place when the caller leaves, without logging a file', async () => {
  const ask = server();
  const before = await auditAbout(t, learner.id);
  expect((await ask(learner, MINE, true)).status).toBe(409);
  expect(await auditAbout(t, learner.id)).toEqual(before);
  expect((await ask(learner)).status).toBe(200);
});

it('refuses HEAD without making or logging a file on either route', async () => {
  const { app } = testApp((api) => registerDataExportRoutes(api, () => t.db), signedInAs(admin));
  for (const [path, person] of [
    [MINE, admin],
    [`/people/${learner.id}/data-export`, learner],
  ] as const) {
    const before = await auditAbout(t, person.id);
    const reply = await localRequest(app, 'head', path);
    expect(reply.status).toBe(405);
    expect(reply.headers.allow).toBe('GET');
    expect(reply.headers['content-disposition']).toBeUndefined();
    expect(await auditAbout(t, person.id)).toEqual(before);
  }
});
