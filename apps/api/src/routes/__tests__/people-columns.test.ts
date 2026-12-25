import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PeoplePage, Person } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openTestDb, seedCourse, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { place, seedTree, type Tree } from '../../__tests__/org-tree-world.js';
import { as, seedPrincipal } from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';

const LEARNED_AT = '2026-12-01T10:00:00.000Z';
const LEARNED = { inProgress: 1, lastActiveAt: LEARNED_AT };

let t: OpenTestDb;
let tree: Tree;
let ada: string;
let admin: Principal;
let nobody: Principal;

beforeAll(async () => {
  t = await openTestDb();
  tree = await seedTree(t.db);
  admin = await seedPrincipal(t, tree.org, 'admin');
  nobody = await seedPrincipal(t, tree.org);
  ada = await seedPerson(t.db, tree.org, { displayName: 'Ada', status: 'active' });
  await place(t.db, tree.org, tree.leeds, ada);
  await place(t.db, tree.org, tree.support, ada);
  for (const completedAt of [new Date(), null]) {
    const courseId = await seedCourse(t.db, tree.org);
    const [{ id: enrolmentId }] = await t.db
      .insert(schema.enrolments)
      .values({ organisationId: tree.org, userId: ada, courseId, completedAt })
      .returning();
    await t.db.insert(schema.attempts).values({ organisationId: tree.org, enrolmentId });
  }
  await t.db
    .insert(schema.learnerActivity)
    .values({ organisationId: tree.org, userId: ada, lastActiveAt: new Date(LEARNED_AT) });
});

afterAll(async () => {
  await t.close();
});

const listed = async (caller: Principal, q = 'ada') => {
  const res = await as(t, caller).get('/people').query({ q });
  expect(res.status).toBe(200);
  return PeoplePage.parse(res.body).items;
};

const overSales = (...permissions: ('people.read' | 'progress.read')[]): Principal => ({
  ...nobody,
  unitRoles: [{ role: 'manager', orgUnitId: tree.sales, permissions }],
});

describe('GET /people: teams and learning', () => {
  it('gives an admin every team, the courses and when the person last learned', async () => {
    const [person] = await listed(admin);

    expect(person.teams).toEqual({
      items: [
        { id: tree.leeds, name: 'Leeds' },
        { id: tree.support, name: 'Support' },
      ],
      total: 2,
    });
    expect(person.learning).toEqual({ given: 2, done: 1, ...LEARNED });
  });

  it('says so of someone in no team, with no courses, who never learned', async () => {
    const [person] = await listed(admin, admin.email);

    expect(person.teams).toEqual({ items: [], total: 0 });
    expect(person.learning).toEqual({ given: 0, done: 0, inProgress: 0, lastActiveAt: null });
  });

  it('names a manager only the teams inside their own', async () => {
    const [person] = await listed(overSales('people.read', 'progress.read'));

    expect(person.teams).toEqual({ items: [{ id: tree.leeds, name: 'Leeds' }], total: 1 });
    expect(person.learning).toEqual({ given: 2, done: 1, ...LEARNED });
  });

  it('keeps the learning from someone who may read people but not progress', async () => {
    const [person] = await listed(overSales('people.read'));

    expect(person.teams.total).toBe(1);
    expect(person.learning).toBeNull();
  });

  it('leaves the teams out of one person', async () => {
    const { body } = await as(t, admin).get(`/people/${ada}`);

    expect(Person.parse(body)).toEqual(body);
    expect(body).not.toHaveProperty('teams');
  });
});

describe('GET /people/:id: how the person is doing', () => {
  const learningOf = async (caller: Principal, id = ada) => {
    const res = await as(t, caller).get(`/people/${id}`);
    expect(res.status).toBe(200);
    return Person.parse(res.body).learning;
  };

  it('gives the courses given, done and in progress, and when they last learned', async () => {
    expect(await learningOf(admin)).toEqual({ given: 2, done: 1, ...LEARNED });
  });

  it('gives it to a manager for the people of their own team', async () => {
    const manager = overSales('people.read', 'progress.read');
    expect(await learningOf(manager)).toMatchObject({ given: 2, inProgress: 1 });
  });

  it('is null for who may read the person but not their progress', async () => {
    expect(await learningOf(overSales('people.read'))).toBeNull();
  });

  it('is null for a person outside the team whose progress the manager may read', async () => {
    const bo = await seedPerson(t.db, tree.org, { displayName: 'Bo', status: 'active' });
    await place(t.db, tree.org, tree.support, bo);
    const role = { role: 'manager' as const };
    const manager: Principal = {
      ...nobody,
      unitRoles: [
        { ...role, orgUnitId: tree.support, permissions: ['people.read'] },
        { ...role, orgUnitId: tree.sales, permissions: ['progress.read'] },
      ],
    };
    expect(await learningOf(manager, bo)).toBeNull();
    expect(await learningOf(manager)).toMatchObject({ given: 2 });
  });
});
