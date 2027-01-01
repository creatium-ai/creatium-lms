import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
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
const gone = { status: 'deactivated' as const, deactivatedAt: new Date() };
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
    [get, people + '?matches=all'],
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
  expect((await call(get, people + '?matches=count&search=rin')).body).toEqual({
    items: [{ id, name: displayName, email, team: null }],
    total: 1,
    nextCursor: null,
  });
  expect((await call(get, people + '?progress=started')).status).toBe(400);
});
it('distinguishes an empty saved group from a missing one', async () => {
  const organisationId = org;
  const userId = await seedPerson(t.db, org, gone);
  const [group] = await t.db
    .insert(schema.notificationGroups)
    .values({ organisationId, name: 'Late' })
    .returning();
  await t.db
    .insert(schema.notificationGroupMembers)
    .values({ organisationId, userId, groupId: group.id });
  const send = (id: string, name?: string) =>
    call(post, root, { ...draft, audience: { kind: 'group', id, name } });
  const answer = await send(group.id);
  expect(answer.status).toBe(404);
  expect(answer.body).toMatchObject({ error: { details: [{ path: 'body.audience.members' }] } });
  const renamed = await send(group.id, 'Early');
  expect(renamed.status).toBe(404);
  expect(renamed.body).toMatchObject({ error: { details: [{ path: 'body.audience.name' }] } });
  expect((await send(crypto.randomUUID())).body).not.toHaveProperty('error.details');
});

it('returns the same active local matches for a course stage and search', async () => {
  const courseId = await seedCourse(t.db, org);
  const join = (userId: string, completedAt?: Date) => ({
    organisationId: org,
    courseId,
    userId,
    completedAt,
  });
  const left = await seedPerson(t.db, org, { displayName, ...gone });
  const newId = await seedPerson(t.db, org, { displayName, status: active });
  await t.db
    .insert(schema.enrolments)
    .values([join(id, new Date()), join(left, new Date()), join(newId)]);
  const url = people + '?matches=all&search=rin&courseId=' + courseId + '&progress=finished';
  expect((await call(get, url)).body).toEqual({
    items: [{ id, name: displayName, email, team: null }],
    total: 1,
    nextCursor: null,
  });
});

it('counts all matches across pages and returns at most 500 in one request', async () => {
  const pick = 'pick';
  const rows = Array.from({ length: 501 }, (_, i) => ({
    organisationId: org,
    email: `${pick}${i}@example.test`,
    displayName:
      [i < 25 && 'few', i < 26 && 'more', i < 500 && 'max'].filter(Boolean).join(' ') || 'extra',
    status: active,
  }));
  await t.db.insert(schema.users).values(rows);
  await seedPerson(t.db, await seedOrganisation(t.db), { displayName: pick, status: active });
  await seedPerson(t.db, org, {
    displayName: pick,
    ...gone,
  });
  for (const [search, total] of [
    ['none', 0],
    ['few', 25],
    ['more', 26],
    ['max', 500],
    [pick, 501],
  ] as const) {
    const url = people + '?search=' + search;
    const page = (await call(get, url + '&matches=count')).body as {
      items: unknown[];
      total: number;
      nextCursor: string;
    };
    expect(page.total).toBe(total);
    expect(page.items).toHaveLength(Math.min(total, 25));
    const all = (await call(get, url + '&matches=all')).body as typeof page;
    expect(all.total).toBe(total);
    expect(all.items).toHaveLength(Math.min(total, 500));
    expect(all.items.slice(0, 25)).toEqual(page.items);
    expect(!!all.nextCursor).toBe(total > 500);
  }
  // The only person of page two leaves before it is opened.
  const url = people + '?search=more&matches=count';
  const { nextCursor } = (await call(get, url)).body as { nextCursor: string };
  const last = eq(schema.users.email, `${pick}25@example.test`);
  await t.db.update(schema.users).set(gone).where(last);
  const later = await call(get, `${url}&cursor=${encodeURIComponent(nextCursor)}`);
  expect(later.body).toEqual({ items: [], nextCursor: null, total: 25 });
});
it('identifies unavailable positions on send and save without disclosing accounts', async () => {
  const left = await seedPerson(t.db, org, { displayName, ...gone });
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

it('says before sending how many people are not on the linked course', async () => {
  const courseId = await seedCourse(t.db, org, { published: false });
  const learner = await seedPerson(t.db, org, { displayName, status: active });
  await t.db.insert(schema.enrolments).values({ organisationId: org, courseId, userId: learner });
  const ask = (linked: string) =>
    call(post, root + '/reach', {
      audience: { kind: 'people', ids: [id, learner] },
      courseId: linked,
    });
  const answer = await ask(courseId);
  expect(answer.status).toBe(200);
  expect(answer.body).toEqual({ published: false, recipients: 2, notOnCourse: 1 });
  expect((await ask(crypto.randomUUID())).status).toBe(404);
});
