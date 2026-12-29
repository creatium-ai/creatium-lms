import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  ErrorBody,
  ImportCheckResponse,
  ImportResponse,
  InvitesResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs } from '../../__tests__/test-app.js';
import { tokenIn, WEB } from '../../__tests__/invites.js';
import { createApp } from '../../app.js';
import { loadPrincipal, type Principal } from '../../auth/principal.js';
import { type RouteInfo } from '../../http/route.js';
import { buildApiDocument } from '../../openapi/document.js';
import { fakeMailer } from '../../mail/mailer.js';

let t: OpenTestDb;
let admin: Principal;
let other: Principal;
let mailer = fakeMailer();
const server = (actor: Principal) =>
  createApp({
    db: t.db,
    authenticate: signedInAs(actor),
    invites: { mailer, webOrigin: WEB },
  });
const post = (actor: Principal, path: string, body?: object) =>
  localRequest(server(actor), 'post', path, body);
const file = (actor: Principal, path: string, csv: string) =>
  localRequest(server(actor), 'post', '/people/import' + path, Buffer.from(csv), {
    'content-type': 'text/csv',
  });
const invite = (actor: Principal, ...emails: string[]) => post(actor, '/invites', { emails });
const peopleOf = async (actor: Principal) =>
  (await t.db.select().from(schema.users)).filter(
    (row) => row.organisationId === actor.organisationId,
  );

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  vi.stubEnv('COMPANY_MAX_PEOPLE', '2');
  admin = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
  other = await seedPrincipal(t, await seedOrganisation(t.db), 'it_admin');
  mailer = fakeMailer();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

it('rolls back a batch before sending mail and counts open invitations once on first sign-in', async () => {
  const email = 'waiting@example.test';
  const batch = await invite(admin, email, 'extra@example.test');
  expect(batch.status).toBe(409);
  expect(ErrorBody.parse(batch.body).error).toMatchObject({
    code: 'company_people_limit',
    limit: 2,
    message: expect.stringMatching(/2 people.*Ask the person who runs this LMS/),
  });
  expect(await peopleOf(admin)).toHaveLength(1);
  expect(mailer.sent).toHaveLength(0);

  const first = await invite(admin, email);
  const { personId } = InvitesResponse.parse(first.body).results[0];
  expect((await invite(admin, 'more@example.test')).status).toBe(409);
  expect((await invite(other, 'theirs@example.test')).status).toBe(200);
  const token = tokenIn(mailer.sent[0]);
  const opened = await localRequest(server(admin), 'get', '/invites/open/' + token);
  expect(opened.status).toBe(200);
  const signedIn = await loadPrincipal(t.db, {
    subject: 'first-visit',
    email,
    emailVerified: true,
  });
  expect(signedIn.id).toBe(personId);
  expect(await peopleOf(admin)).toHaveLength(2);
  expect(await peopleOf(other)).toHaveLength(2);
});

it('refuses direct additions and reactivation at the cap, and gives a place back on deactivation', async () => {
  const current = await seedPerson(t.db, admin.organisationId);
  const former = await seedPerson(t.db, admin.organisationId, {
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  const person = { email: 'new@example.test', displayName: 'New Learner' };
  expect((await post(admin, '/people', person)).status).toBe(409);
  expect((await post(other, '/people', person)).status).toBe(201);
  const reactivate = () => post(admin, '/people/' + former + '/reactivate');
  expect(ErrorBody.parse((await reactivate()).body).error.code).toBe('company_people_limit');
  expect((await post(admin, '/people/' + current + '/deactivate')).status).toBe(200);
  expect((await reactivate()).status).toBe(200);
});

it('reports excess CSV rows in file order and skips them only with skipRefused', async () => {
  const csv = 'email\nz@example.test\na@example.test\nb@example.test';
  const check = ImportCheckResponse.parse((await file(admin, '/check', csv)).body);
  expect(check).toMatchObject({
    counts: { new: 1, existing: 0, refused: 2 },
    peopleLimit: 2,
    overLimit: 2,
  });
  expect(check.rows.map(({ line, reason }) => [line, reason])).toEqual([
    [3, 'people_limit'],
    [4, 'people_limit'],
    [2, undefined],
  ]);
  const denied = await file(admin, '', csv);
  expect(denied.status).toBe(409);
  expect(ErrorBody.parse(denied.body).error).toMatchObject({
    refused: 2,
    limit: 2,
    message: expect.stringContaining('2 people did not fit'),
  });
  expect(await peopleOf(admin)).toHaveLength(1);
  expect(ImportResponse.parse((await file(admin, '?skipRefused=true', csv)).body)).toEqual({
    added: 1,
    changed: 0,
    existing: 0,
    skipped: 2,
    peopleLimit: 2,
    overLimit: 2,
  });
  expect((await peopleOf(admin)).map(({ email }) => email)).toContain('z@example.test');
  expect(ImportResponse.parse((await file(other, '', 'email\na@example.test')).body)).toEqual({
    added: 1,
    changed: 0,
    existing: 0,
    skipped: 0,
  });
});

async function directory(actor: Principal) {
  const app = server(actor);
  const { token } = (await localRequest(app, 'post', '/admin/scim/tokens', {})).body as {
    token: string;
  };
  return (method: string, path: string, body?: object) =>
    localRequest(app, method, '/scim/v2/Users' + path, body, {
      'content-type': 'application/scim+json',
      authorization: 'Bearer ' + token,
    });
}

it('answers SCIM create, PATCH, PUT and restore with a SCIM error and keeps inactive users free', async () => {
  const call = await directory(admin);
  const otherCall = await directory(other);
  const person = { userName: 'paused@example.test', externalId: 'paused' };
  const paused = await call('post', '', { ...person, active: false });
  expect(paused.status).toBe(201);
  const path = '/' + (paused.body as { id: string }).id;
  expect((await call('post', '', { userName: 'last@example.test' })).status).toBe(201);
  expect((await otherCall('post', '', person)).status).toBe(201);
  const refused = async (method: string, url: string, body: object) => {
    const response = await call(method, url, body);
    expect(response.status).toBe(403);
    expect(response.headers['content-type']).toMatch(/application\/scim\+json/);
    expect(response.body).toEqual({
      schemas: ['urn:ietf:params:scim:api:messages:2.0:Error'],
      status: '403',
      detail: expect.stringMatching(/2 people.*Ask the person who runs this LMS/),
    });
  };
  await refused('post', '', { userName: 'overflow@example.test' });
  await refused('put', path, { ...person, active: true });
  await refused('patch', path, {
    schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
    Operations: [{ op: 'replace', path: 'active', value: true }],
  });
  expect((await call('get', path)).body).toMatchObject({ active: false });
  expect((await call('delete', path)).status).toBe(204);
  await refused('post', '', person);
  expect((await call('get', path)).status).toBe(404);
});

it('admits one simultaneous addition per organisation at the last place', async () => {
  for (const actor of [admin, other]) {
    const second = await seedPrincipal(t, actor.organisationId, 'admin');
    vi.stubEnv('COMPANY_MAX_PEOPLE', '3');
    const added = await Promise.all([
      post(actor, '/people', { email: 'more@example.test', displayName: 'More' }),
      invite(second, 'another@example.test'),
    ]);
    expect(added.filter(({ status }) => status < 300)).toHaveLength(1);
    const rejected = added.find(({ status }) => status === 409);
    expect(ErrorBody.parse(rejected?.body).error.code).toBe('company_people_limit');
    expect(await peopleOf(actor)).toHaveLength(3);
  }
});

it('documents the company limit on all four operations that can add people', () => {
  const { document } = buildApiDocument(server(admin).locals.routes as RouteInfo[]);
  for (const path of ['/invites', '/people', '/people/import', '/people/{id}/reactivate']) {
    expect(document.paths[path].post).toMatchObject({
      responses: { '409': { 'x-error-codes': expect.arrayContaining(['company_people_limit']) } },
    });
  }
});
