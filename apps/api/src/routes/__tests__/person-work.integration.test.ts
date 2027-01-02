import { DIRECT_MANAGER_PROBLEMS as WHY } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerPeopleRoutes } from '../people.js';

let t: OpenTestDb;
let organisationId: string;
let team: string;
let [person, boss] = ['', ''];
let admin: ReturnType<typeof as>;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** The API as somebody with these permissions, or with them over one team. */
function as(id: string, given: Pick<Principal, 'permissions' | 'unitRoles'>) {
  const { app } = testApp(
    (routes) => registerPeopleRoutes(routes, () => t.db),
    signedInAs({ ...PERSON, id, organisationId, ...given }),
  );
  return {
    get: (who = person) => request(app).get(`/people/${who}`),
    save: (body: object, who = person) => request(app).patch(`/people/${who}`).send(body),
  };
}

beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  person = await seedPerson(t.db, organisationId);
  boss = await seedPerson(t.db, organisationId, { displayName: 'Ada Boss' });
  team = await seedUnit(t.db, organisationId);
  await t.db
    .insert(schema.orgUnitMembers)
    .values({ organisationId, userId: person, orgUnitId: team });
  const id = await seedPerson(t.db, organisationId, { status: 'active' });
  await t.db.insert(schema.roleAssignments).values({ organisationId, userId: id, role: 'admin' });
  admin = as(id, { permissions: ['people.manage', 'people.read'] });
});

it('an admin gives both and reads them again', async () => {
  const { body } = await admin.save({ directManagerId: boss, startDate: '2026-12-28' }).expect(200);
  expect(body.work).toMatchObject({
    directManager: { id: boss, displayName: 'Ada Boss', status: 'invited' },
    startDate: '2026-12-28',
  });
  expect((await admin.get().expect(200)).body.work).toEqual(body.work);
});

it('who may only read people, or runs the team of the person, is not told', async () => {
  await admin.save({ directManagerId: boss }).expect(200);
  const reader = as(await seedPerson(t.db, organisationId), { permissions: ['people.read'] });
  const teamManager = as(await seedPerson(t.db, organisationId), {
    permissions: [],
    unitRoles: [{ orgUnitId: team, role: 'manager', permissions: ['people.read'] }],
  });
  for (const other of [reader, teamManager]) {
    expect((await other.get().expect(200)).body).not.toHaveProperty('work');
    await other.save({ directManagerId: null }).expect(403);
  }
});

it('the direct manager gets no access from it', async () => {
  await admin.save({ directManagerId: boss }).expect(200);
  await as(boss, { permissions: [], unitRoles: [] }).get().expect(403);
});

it('says why it was refused, in words the page can read', async () => {
  const pathsOf = async (body: object, who = person): Promise<string[]> => {
    const answer = await admin.save(body, who).expect(409);
    return answer.body.error.details.map(({ path }: { path: string }) => path);
  };
  const stranger = await seedPerson(t.db, await seedOrganisation(t.db));
  await admin.save({ directManagerId: boss }).expect(200);
  expect(await pathsOf({ directManagerId: person })).toContain(WHY.self);
  expect(await pathsOf({ directManagerId: person }, boss)).toContain(WHY.loop);
  expect(await pathsOf({ directManagerId: stranger })).toContain(WHY.gone);
  const late = { directManagerId: null, was: { directManagerId: stranger } };
  expect(await pathsOf(late)).toContain('directManagerId');
  await admin.save({ startDate: '2026-02-30' }).expect(400);
});
