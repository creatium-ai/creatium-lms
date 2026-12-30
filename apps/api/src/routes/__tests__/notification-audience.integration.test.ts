import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerNotificationRoutes } from '../notifications.js';

const slash = '/';
const root = '/admin/notifications';
const people = root + '/people';
const groups = root + '/groups';
const post = 'POST';
const get = 'GET';
const active = 'active';
const draft = { title: 'Welcome', message: 'Read this.' };
let t: OpenTestDb;
const email = 'rin@example.test';
const displayName = 'Rin Vale';
let org: string;
let id: string;
let other: string;
let call: ReturnType<typeof makeCaller>;

function makeCaller(organisationId: string, allowed = true) {
  const principal = {
    ...PERSON,
    id,
    organisationId,
    permissions: allowed ? ['platform.manage' as const] : ['people.read' as const],
  };
  const { app } = testApp(
    (api) => registerNotificationRoutes(api, () => t.db),
    signedInAs(principal),
  );
  return (method: string, path: string, body?: object) => localRequest(app, method, path, body);
}
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  id = await seedPerson(t.db, org, { status: active, displayName, email });
  await t.db
    .insert(schema.roleAssignments)
    .values({ organisationId: org, userId: id, role: 'it_admin' });
  other = await seedPerson(t.db, await seedOrganisation(t.db), { status: active, displayName });
  call = makeCaller(org);
});
afterAll(() => t.close());

it('limits every route to platform management', async () => {
  const denied = makeCaller(PERSON.organisationId, false);
  for (const [method, path] of [
    [get, people],
    [get, groups],
    [post, groups],
    ['PUT', groups + slash + id],
    ['DELETE', groups + slash + id],
    [get, root + slash + id + '/result'],
    [post, root + slash + id + '/remind'],
  ]) {
    expect((await denied(method, path)).status).toBe(403);
  }
});
it('searches only active local people and requires a course for progress', async () => {
  expect((await call(get, people + '?search=rin')).body).toEqual({
    items: [{ id, name: displayName, email, team: null }],
    nextCursor: null,
  });
  expect((await call(get, people + '?progress=started')).status).toBe(400);
});
it('identifies unavailable positions on send and save without disclosing accounts', async () => {
  const left = await seedPerson(t.db, org, {
    status: 'deactivated',
    deactivatedAt: new Date(),
    displayName,
  });
  const ids = [left, id, other, crypto.randomUUID()];
  const audience = { kind: 'people', ids };
  const check = (answer: { status: number; body: unknown }, path: string) => {
    expect(answer.status).toBe(404);
    const details = [0, 2, 3].map((i) => ({ path: path + i, message: 'Person not found' }));
    expect(answer.body).toMatchObject({ error: { code: 'not_found', details } });
  };
  check(await call(post, root, { ...draft, audience }), 'body.audience.ids.');
  check(await call(post, groups, { name: 'Morning', ids }), 'body.ids.');
});
it('refuses foreign or missing ids alike and validates the list size', async () => {
  const send = (ids: string[]) => call(post, root, { ...draft, audience: { kind: 'people', ids } });
  for (const bad of [other, crypto.randomUUID()]) {
    expect((await send([id, bad])).status).toBe(404);
    expect((await call(post, groups, { name: 'East', ids: [bad] })).status).toBe(404);
  }
  expect((await send(Array.from({ length: 501 }, () => crypto.randomUUID()))).status).toBe(400);
  expect((await send([id, id])).status).toBe(400);
});
it('saves, renames and removes a group and gives only totals for the send', async () => {
  const saved = await call(post, groups, { name: 'West', ids: [id] });
  expect(saved.status).toBe(201);
  const group = saved.body as { id: string };
  const path = groups + slash + group.id;
  expect((await call('PUT', path, { name: 'North' })).status).toBe(200);
  const sent = await call(post, root, { ...draft, audience: { kind: 'group', id: group.id } });
  expect(sent.status).toBe(201);
  expect((await call('DELETE', path)).status).toBe(204);
  const notice = root + slash + (sent.body as { id: string }).id;
  expect((await call(get, notice + '/result')).body).toEqual({
    title: draft.title,
    recipients: 1,
    opened: 0,
    waiting: 1,
    teams: [],
    reminder: 'early',
  });
  expect((await call(post, notice + '/remind')).status).toBe(409);
});
