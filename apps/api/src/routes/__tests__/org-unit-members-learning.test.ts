import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { OrgUnitMemberList, type Permission, type PersonLearning } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { place, seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { registerOrgUnitMemberRoutes } from '../org-unit-members.js';

const LEARNED_AT = '2026-12-01T10:00:00.000Z';
const CROWD = 12;

let t: OpenTestDb;
let tree: Tree;
let admin: Principal;
let nobody: Principal;
let crowded: string;

const person = async (displayName: string, ...units: string[]): Promise<string> => {
  const id = await seedPerson(t.db, tree.org, { displayName, status: 'active' });
  for (const unit of units) {
    await place(t.db, tree.org, unit, id);
  }
  return id;
};

beforeAll(async () => {
  t = await openTestDb();
  tree = await seedTree(t.db);
  admin = await seedPrincipal(t, tree.org, 'admin');
  nobody = await seedPrincipal(t, tree.org);
  const ada = await person('Ada', tree.support, tree.leeds);
  await person('Bo', tree.support);
  for (const completedAt of [new Date(), null]) {
    const courseId = await seedCourse(t.db, tree.org);
    await t.db
      .insert(schema.enrolments)
      .values({ organisationId: tree.org, userId: ada, courseId, completedAt });
  }
  await t.db
    .insert(schema.learnerActivity)
    .values({ organisationId: tree.org, userId: ada, lastActiveAt: new Date(LEARNED_AT) });
  crowded = await seedUnit(t.db, tree.org, { name: 'Crowded', parentId: tree.support });
  for (let n = 0; n < CROWD; n += 1) {
    await person(`Person ${n}`, crowded);
  }
});

afterAll(async () => {
  await t.close();
});

const over = (orgUnitId: string, ...permissions: Permission[]) => ({
  role: 'manager' as const,
  orgUnitId,
  permissions,
});

/** What the page of a unit says of how each of its people is doing, by name. */
async function learningIn(caller: Principal, unit: string, query = '') {
  const { app } = testApp(
    (api) => registerOrgUnitMemberRoutes(api, () => t.db),
    signedInAs(caller),
  );
  const res = await request(app).get(`/org-units/${unit}/members${query}`);
  expect(res.status).toBe(200);
  const { items } = OrgUnitMemberList.parse(res.body);
  expect(items).toEqual(res.body.items);
  return new Map<string | null, PersonLearning | null | undefined>(
    items.map(({ displayName, learning }) => [displayName, learning]),
  );
}

describe('GET /org-units/:id/members: how each person is doing', () => {
  it('gives the courses, those done and when they last learned', async () => {
    const learning = await learningIn(admin, tree.support);

    expect(learning.get('Ada')).toEqual({
      given: 2,
      done: 1,
      inProgress: 0,
      lastActiveAt: LEARNED_AT,
    });
    expect(learning.get('Bo')).toEqual({ given: 0, done: 0, inProgress: 0, lastActiveAt: null });
  });

  it('says nothing of people outside the teams whose progress the caller may read', async () => {
    const manager = {
      ...nobody,
      unitRoles: [over(tree.support, 'people.read'), over(tree.leeds, 'progress.read')],
    };
    const learning = await learningIn(manager, tree.support);

    expect(learning.get('Ada')).toMatchObject({ given: 2, done: 1 });
    expect(learning.get('Bo')).toBeNull();
  });

  it('says nothing at all to a caller who may read people but no progress', async () => {
    const reader = { ...nobody, unitRoles: [over(tree.support, 'people.read')] };

    expect([...(await learningIn(reader, tree.support)).values()]).toEqual([null, null]);
  });

  it('costs one read for a page, however many people are on it', async () => {
    const { $client } = t.db as unknown as { $client: { query: () => Promise<unknown> } };
    const query = vi.spyOn($client, 'query');
    const readsFor = async (caller: Principal, limit: number): Promise<number> => {
      query.mockClear();
      expect((await learningIn(caller, crowded, `?limit=${limit}`)).size).toBe(limit);
      return query.mock.calls.length;
    };
    const manager = { ...nobody, unitRoles: [over(crowded, 'people.read', 'progress.read')] };
    const reader = { ...nobody, unitRoles: [over(crowded, 'people.read')] };

    const one = await readsFor(manager, 1);
    expect(one).toBe((await readsFor(reader, 1)) + 1);
    expect(await readsFor(manager, CROWD)).toBe(one);
    query.mockRestore();
  });
});
