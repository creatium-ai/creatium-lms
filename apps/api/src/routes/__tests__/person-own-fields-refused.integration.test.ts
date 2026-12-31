import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { registerOwnFieldRoutes } from '../own-fields.js';
import { registerPeopleRoutes } from '../people.js';

type App = ReturnType<typeof testApp>['app'];

let t: OpenTestDb;
let organisationId: string;
let person: string;
let app: App;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  person = await seedPerson(t.db, organisationId);
  const id = await seedPerson(t.db, organisationId, { status: 'active' });
  await t.db.insert(schema.roleAssignments).values({ organisationId, userId: id, role: 'admin' });
  const permissions = ['org.manage', 'people.manage', 'people.read'] as const;
  ({ app } = testApp(
    (routes) => {
      registerOwnFieldRoutes(routes, () => t.db);
      registerPeopleRoutes(routes, () => t.db);
    },
    signedInAs({ ...PERSON, id, organisationId, permissions: [...permissions] }),
  ));
});

const create = async (body: object) =>
  (await request(app).post('/own-fields').send(body).expect(201)).body;
const save = (body: object, whom = person) => request(app).patch(`/people/${whom}`).send(body);

/** Saves the name of the person and a second value, and gives the reason why neither was saved. */
async function refusedBecause(value: { id: string; value: unknown }, was?: unknown) {
  const site = await create({ name: 'Cost center', kind: 'text' });
  const ownFields = [{ id: site.id, value: '4100' }, value];
  const seen = was === undefined ? {} : { was: { ownFields: [{ id: value.id, value: was }] } };
  const res = await save({ displayName: 'Ada', ownFields, ...seen }).expect(409);
  const { code, message, details } = res.body.error;
  expect(code).toBe('conflict');
  const [place, reason, ...more] = details;
  expect(place).toEqual({ path: 'body.ownFields.1.value', message });
  expect(more).toEqual([]);
  const { body } = await request(app).get(`/people/${person}`).expect(200);
  expect(body.displayName).not.toBe('Ada');
  expect(body.ownFields).not.toContainEqual(ownFields[0]);
  return { ...reason, text: res.text };
}

it('somebody else has the same, and it is not said who', async () => {
  const number = await create({ name: 'Employee number', kind: 'text', isUnique: true });
  const other = await seedPerson(t.db, organisationId, { displayName: 'Grace' });
  await save({ ownFields: [{ id: number.id, value: 'A-17' }] }, other).expect(200);
  const { path, text } = await refusedBecause({ id: number.id, value: 'a-17' });
  expect(path).toBe('own_value.taken');
  expect(text).not.toMatch(new RegExp(`Grace|${other}`));
});

it('somebody else changed it since', async () => {
  const site = await create({ name: 'Site', kind: 'text' });
  await save({ ownFields: [{ id: site.id, value: 'Oslo' }] }).expect(200);
  const { path, text } = await refusedBecause({ id: site.id, value: 'Bonn' }, 'Berlin');
  expect(path).toBe('own_value.changed_since');
  expect(text).not.toContain('Oslo');
});

it('the field was deleted', async () => {
  const site = await create({ name: 'Site', kind: 'text' });
  await request(app).delete(`/own-fields/${site.id}`).query({ revision: 0 }).expect(204);
  const { path } = await refusedBecause({ id: site.id, value: 'Oslo' });
  expect(path).toBe('own_value.field_gone');
});

it('the choice was deleted, which is a conflict and not a mistake', async () => {
  const site = await create({ name: 'Site', kind: 'choice', options: ['Berlin', 'Oslo'] });
  const [berlin, oslo] = site.options;
  const without = { revision: 0, options: [oslo] };
  await request(app).patch(`/own-fields/${site.id}`).send(without).expect(200);
  const { path, message } = await refusedBecause({ id: site.id, value: berlin.id });
  expect(path).toBe('own_value.choice_gone');
  expect(message).toBe('This choice is no longer in the list');
});
