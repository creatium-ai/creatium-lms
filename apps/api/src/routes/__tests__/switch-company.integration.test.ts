import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { ErrorBody, NewCalendarLink, PeoplePage, Person } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedPerson, seedUnit } from '@open-lms/db/testing';
import { place } from '../../__tests__/org-tree-world.js';
import { sharedMembers } from '../../__tests__/shared-member.js';

const member = sharedMembers();
const groupPath = '/Staff';

async function mappedStaff() {
  const { db, first, second, session } = await member([[], []]);
  await db.insert(schema.groupRoleMappings).values([
    { organisationId: first.org, groupPath, role: 'manager' },
    { organisationId: second.org, groupPath, role: 'author' },
  ]);
  const call = await session({ groups: [groupPath] });
  return { db, first, second, call };
}

it('reads staff details only where the sign-in group makes the caller a manager', async () => {
  const { db, first, second, call } = await mappedStaff();
  const colleague = await seedPerson(db, first.org, { status: 'active' });
  const other = await seedPerson(db, second.org, { status: 'active' });
  const seen = await call(first.org, 'get', `/people/${colleague}`).expect(200);
  expect(Person.parse(seen.body).id).toBe(colleague);
  const denied = await call(second.org, 'get', `/people/${other}`).expect(403);
  expect(ErrorBody.parse(denied.body).error.code).toBe('forbidden');
});

it('creates drafts only where that same group makes the caller an author', async () => {
  const { first, second, call } = await mappedStaff();
  const draft = { title: 'Private draft' };
  await call(second.org, 'post', '/courses').send(draft).expect(201);
  await call(first.org, 'post', '/courses').send(draft).expect(403);
  const drafts = await call(second.org, 'get', '/courses').expect(200);
  expect(drafts.body.items).toMatchObject([draft]);
});

it('losing a group in one LMS leaves a manual author grant in the other intact', async () => {
  const { first, second, db, session } = await member([['author'], []]);
  await db.insert(schema.groupRoleMappings).values({
    organisationId: second.org,
    groupPath,
    role: 'author',
  });
  const before = await session({ groups: [groupPath] });
  await before(second.org, 'get', '/courses').expect(200);
  const after = await session({ groups: [] });
  const draft = { title: 'New draft' };
  await after(second.org, 'post', '/courses').send(draft).expect(403);
  await after(first.org, 'post', '/courses').send(draft).expect(201);
});

it('a pending admin who manages a team can see only that team until proving a code', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const {
    db,
    second: { org, id },
    session,
  } = await member([['manager'], ['it_admin']]);
  const unit = await seedUnit(db, org);
  const inside = await seedPerson(db, org, { status: 'active' });
  const outside = await seedPerson(db, org, { status: 'active' });
  await place(db, org, unit, inside);
  await db.insert(schema.roleAssignments).values({
    organisationId: org,
    userId: id,
    role: 'manager',
    orgUnitId: unit,
  });
  const call = await session();
  const page = await call(org, 'get', '/people').expect(200);
  expect(PeoplePage.parse(page.body).items.map((person) => person.id)).toEqual([inside]);
  await call(org, 'get', `/people/${outside}`).expect(404);
  const proven = await session({ amr: ['pwd', 'otp'] });
  await proven(org, 'get', `/people/${outside}`).expect(200);
});

it('a manager cannot deactivate a colleague using an admin role still waiting for a code', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const {
    db,
    first: { org },
    session,
  } = await member([['manager', 'admin'], []]);
  const person = await seedPerson(db, org, { status: 'active' });
  const call = await session();
  const path = `/people/${person}`;
  await call(org, 'post', `${path}/deactivate`).expect(403);
  expect((await call(org, 'get', path).expect(200)).body.status).toBe('active');
  const proven = await session({ amr: ['pwd', 'otp'] });
  await proven(org, 'post', `${path}/deactivate`).expect(200);
});

it('an author can draft but cannot grant another author access before proving the admin code', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const {
    db,
    first: { org },
    session,
  } = await member([['author', 'it_admin'], []]);
  const person = await seedPerson(db, org, { status: 'active' });
  const call = await session();
  await call(org, 'post', '/courses').send({ title: 'First draft' }).expect(201);
  const path = `/people/${person}`;
  await call(org, 'put', `${path}/roles/author`).expect(403);
  const proven = await session({ amr: ['pwd', 'otp'] });
  expect((await proven(org, 'get', path).expect(200)).body.roles).toEqual([]);
  await proven(org, 'put', `${path}/roles/author`).expect(200);
});

it('a manager with a pending auditor role needs a code to download the audit log', async () => {
  vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
  const { first, second, session } = await member([['manager', 'auditor'], ['manager']]);
  const path = '/audit-events/export';
  const call = await session();
  await call(first.org, 'get', '/people').expect(200);
  await call(first.org, 'get', path).expect(403);
  const proven = await session({ amr: ['pwd', 'otp'] });
  await proven(first.org, 'get', path).expect(200);
  await proven(second.org, 'get', path).expect(403);
});

it('an admin cannot download a role report where they are only an auditor', async () => {
  const { db, first, second, session } = await member([['admin'], ['auditor']]);
  const email = 'colleague@example.test';
  const userId = await seedPerson(db, second.org, { email, status: 'active' });
  await db
    .insert(schema.roleAssignments)
    .values({ organisationId: second.org, userId, role: 'author' });
  const call = await session();
  const report = await call(first.org, 'get', '/roles/export').expect(200);
  expect(report.text).toContain('@example.test');
  expect(report.text).not.toContain(email);
  await call(second.org, 'get', '/roles/export').expect(403);
  await call(second.org, 'get', '/audit-events').expect(200);
});

it('consent to share documents in one LMS never opts the same learner in elsewhere', async () => {
  const { first, second, session } = await member([[], []]);
  const call = await session();
  const path = '/me/consents';
  await call(second.org, 'put', `${path}/docs`)
    .send({ granted: true, noticeVersion: 'v1' })
    .expect(200);
  for (const [org, granted] of [
    [first.org, false],
    [second.org, true],
  ] as const) {
    const { body } = await call(org, 'get', path).expect(200);
    expect(body.consents).toContainEqual(expect.objectContaining({ source: 'docs', granted }));
  }
});

it('revoking a private calendar link leaves only the other company feed working', async () => {
  const { first, second, session, app } = await member([[], []]);
  const call = await session();
  const path = '/me/calendar-link';
  const feed = async (org: string) => {
    const { body } = await call(org, 'post', path).send({ replaces: null }).expect(200);
    const { url } = NewCalendarLink.parse(body);
    const key = /\/calendar\/([\w-]+)\.ics$/.exec(url)?.[1];
    expect(key).toBeDefined();
    return `/calendar/${key}`;
  };
  const left = await feed(first.org);
  const right = await feed(second.org);
  await request(app).get(right).expect(200);
  await call(second.org, 'delete', path).expect(200);
  await request(app).get(right).expect(404);
  await request(app).get(left).expect(200);
});
