import { permissionsOf } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PERSON, signedInAs } from '../../__tests__/test-app.js';
import { createApp } from '../../app.js';

const SETTING = '/admin/course-requests';
const MINE = '/me/team-requests';
const ON = { managersAnswer: true };

let t: OpenTestDb;
let org: string;
let course: string;
let admin: string;
let boss: string;
let ada: string;

const as = (id: string, role = 'learner', organisationId = org) =>
  request(
    createApp({
      db: t.db,
      authenticate: signedInAs({
        ...PERSON,
        id,
        organisationId,
        roles: [role],
        permissions: permissionsOf([role]),
      }),
    }),
  );
const owner = () => as(admin, 'it_admin');
const waiting = async (id: string) => (await as(id).get(MINE).expect(200)).body;
const answer = (who: string, id: string, body: object) =>
  as(who).post(`${MINE}/${id}/answer`).send(body);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const person = () => seedPerson(t.db, org, { status: 'active', displayName: 'Somebody' });
  [admin, boss, ada] = [await person(), await person(), await person()];
  await t.db
    .insert(schema.roleAssignments)
    .values({ organisationId: org, userId: admin, role: 'it_admin' });
  await t.db
    .insert(schema.workDetails)
    .values({ organisationId: org, userId: ada, directManagerId: boss });
  course = await seedCourse(t.db, org, { title: 'Leading a conversation' });
  await t.db
    .insert(schema.courseCatalogSettings)
    .values({ courseId: course, organisationId: org, enabled: true, askFirst: true });
  await as(ada).put(`/me/catalog/${course}`).expect(200, { status: 'requested' });
});

it('is set by an admin of either kind, and is off before', async () => {
  await owner().get(SETTING).expect(200, { managersAnswer: false });
  await as(admin, 'admin').get(SETTING).expect(200, { managersAnswer: false });
  for (const role of ['learner', 'manager', 'author', 'auditor']) {
    await as(ada, role).get(SETTING).expect(403);
    await as(ada, role).put(SETTING).send(ON).expect(403);
  }
  await owner().put(SETTING).send({}).expect(400);
  await owner().put(SETTING).send(ON).expect(200, ON);
  await owner().get(SETTING).expect(200, ON);
});

it('gives the manager the request, and the course to who is approved', async () => {
  expect(await waiting(boss)).toEqual({ total: 0, requests: [] });
  const before = await owner().get(`/courses/${course}/join-requests`).expect(200);
  expect(before.body.requests.people[0]).not.toHaveProperty('manager');
  await owner().put(SETTING).send(ON).expect(200);
  const { requests } = await waiting(boss);
  expect(requests).toMatchObject([{ name: 'Somebody', course: 'Leading a conversation' }]);
  const after = await owner().get(`/courses/${course}/join-requests`).expect(200);
  expect(after.body.requests.people[0]).toHaveProperty('manager', 'Somebody');
  const [{ id }] = requests;
  await answer(boss, id, { approve: true }).expect(200, { status: 'enrolled' });
  await answer(boss, id, { approve: true }).expect(404);
  expect(await waiting(boss)).toEqual({ total: 0, requests: [] });
});

it('refuses everybody else, also with the same id in another company', async () => {
  await owner().put(SETTING).send(ON).expect(200);
  const [{ id }] = (await waiting(boss)).requests;
  const yes = { approve: true };
  await answer(admin, id, yes).expect(404);
  await answer(ada, id, yes).expect(404);
  const other = await seedOrganisation(t.db);
  const stranger = await seedPerson(t.db, other, { status: 'active' });
  await as(stranger, 'it_admin', other).post(`${MINE}/${id}/answer`).send(yes).expect(404);
  await answer(boss, id, { approve: true, reason: 'Yes' }).expect(400);
  await answer(boss, 'none', yes).expect(400);
  await answer(boss, id, { approve: false, reason: 'Next month.' }).expect(200);
});
