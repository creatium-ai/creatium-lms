import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { PERSON, signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { personTool } from '../people-tools.js';
import { registerOwnFieldRoutes } from '../own-fields.js';
import { registerPeopleRoutes } from '../people.js';

let t: OpenTestDb;
let organisationId: string;
let person: string;
let team: string;
let admin: ReturnType<typeof as>;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** The API as somebody with these permissions, or with them over one team. */
function as(id: string, given: Pick<Principal, 'permissions' | 'unitRoles'>) {
  const { app } = testApp(
    (routes) => {
      registerOwnFieldRoutes(routes, () => t.db);
      registerPeopleRoutes(routes, () => t.db);
    },
    signedInAs({ ...PERSON, id, organisationId, ...given }),
  );
  return {
    list: async () => (await request(app).get('/own-fields').expect(200)).body,
    fields: async () => (await request(app).get('/own-fields').expect(200)).body.items,
    create: async (body: object) =>
      (await request(app).post('/own-fields').send(body).expect(201)).body,
    read: async () => (await request(app).get(`/people/${person}`).expect(200)).body,
    save: (body: object) => request(app).patch(`/people/${person}`).send(body),
    change: (field: string, body: object) => request(app).patch(`/own-fields/${field}`).send(body),
    remove: (field: string) => request(app).delete(`/own-fields/${field}`).query({ revision: 0 }),
  };
}

beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  person = await seedPerson(t.db, organisationId);
  team = await seedUnit(t.db, organisationId);
  await t.db
    .insert(schema.orgUnitMembers)
    .values({ organisationId, userId: person, orgUnitId: team });
  const id = await seedPerson(t.db, organisationId, { status: 'active' });
  await t.db.insert(schema.roleAssignments).values({ organisationId, userId: id, role: 'admin' });
  admin = as(id, { permissions: ['org.manage', 'people.manage', 'people.read'] });
});

const manager = async () =>
  as(await seedPerson(t.db, organisationId), {
    permissions: [],
    unitRoles: [{ orgUnitId: team, role: 'manager', permissions: ['people.read'] }],
  });

it('a company without fields gets the answers it always got', async () => {
  expect(await admin.read()).not.toHaveProperty('ownFields');
  const { body } = await admin.save({ displayName: 'Ada' }).expect(200);
  expect(body).not.toHaveProperty('ownFields');
  expect(await (await manager()).fields()).toEqual([]);
});

it('saves the values with the name, and answers with all of them', async () => {
  const number = await admin.create({ name: 'Employee number', kind: 'text' });
  const start = await admin.create({ name: 'Start', kind: 'date' });
  expect((await admin.read()).ownFields).toEqual([]);
  const ownFields = [
    { id: number.id, value: '00123' },
    { id: start.id, value: '2026-12-28' },
  ];
  const { body } = await admin.save({ displayName: 'Ada', ownFields }).expect(200);
  expect(body).toMatchObject({ displayName: 'Ada', ownFields });
  expect((await admin.read()).ownFields).toEqual(ownFields);
});

describe('a team manager', () => {
  it('does not learn that a hidden field is there', async () => {
    const hidden = await admin.create({ name: 'Salary band', kind: 'text' });
    await admin.save({ ownFields: [{ id: hidden.id, value: 'E7' }] }).expect(200);
    const reader = await manager();
    expect(await reader.list()).toEqual({ items: [] });
    expect(await reader.read()).not.toHaveProperty('ownFields');
  });

  it('sees an open one with its value, and changes nothing', async () => {
    const hidden = await admin.create({ name: 'Salary band', kind: 'text' });
    const open = await admin.create({ name: 'Site', kind: 'text', managersSee: true });
    const ownFields = [
      { id: hidden.id, value: 'E7' },
      { id: open.id, value: 'Berlin' },
    ];
    await admin.save({ ownFields }).expect(200);
    const reader = await manager();
    expect(await reader.fields()).toEqual([open]);
    const seen = await reader.read();
    expect(seen.ownFields).toEqual([{ id: open.id, value: 'Berlin' }]);
    expect(JSON.stringify(seen)).not.toContain(hidden.id);
    await reader.save({ ownFields: [{ id: open.id, value: 'Oslo' }] }).expect(403);
  });
});

it('somebody who changes people but not the company knows every field', async () => {
  const hidden = await admin.create({ name: 'Salary band', kind: 'text' });
  const helper = as(await seedPerson(t.db, organisationId), {
    permissions: ['people.manage', 'people.read'],
  });
  expect(await helper.fields()).toEqual([hidden]);
  await helper.remove(hidden.id).expect(403);
});

describe('what is refused', () => {
  it('names the place in the request and nobody else', async () => {
    const start = await admin.create({ name: 'Start', kind: 'date' });
    const number = await admin.create({ name: 'Employee number', kind: 'text', isUnique: true });
    const other = await seedPerson(t.db, organisationId, { displayName: 'Grace' });
    await t.db.insert(schema.personFieldValues).values({
      ...{ organisationId, userId: other, fieldId: number.id },
      ...{ kind: 'text', isUnique: true, textValue: 'A-17' },
    });
    const wrong = [
      { id: number.id, value: '1' },
      { id: start.id, value: 'soon' },
    ];
    const { body } = await admin.save({ ownFields: wrong }).expect(400);
    expect(body.error.details).toMatchObject([{ path: 'body.ownFields.1.value' }]);
    const taken = await admin.save({ ownFields: [{ id: number.id, value: 'a-17' }] }).expect(409);
    expect(taken.body.error.details).toMatchObject([{ path: 'body.ownFields.0.value' }]);
    expect(taken.text).not.toMatch(new RegExp(`Grace|${other}`));
    expect((await admin.read()).ownFields).toEqual([]);
  });

  it('is a choice that is no longer in the list, as a conflict and not a mistake', async () => {
    const field = await admin.create({ name: 'Site', kind: 'choice', options: ['Berlin', 'Oslo'] });
    const [berlin, oslo] = field.options;
    await admin.change(field.id, { revision: 0, options: [oslo] }).expect(200);
    const gone = await admin.save({ ownFields: [{ id: field.id, value: berlin.id }] }).expect(409);
    const message = 'This choice is no longer in the list';
    expect(gone.body.error.details).toEqual([{ path: 'body.ownFields.0.value', message }]);
  });

  it('is a deletion of what people have', async () => {
    const field = await admin.create({ name: 'Site', kind: 'choice', options: ['Berlin', 'Oslo'] });
    const [berlin, oslo] = field.options;
    const ownFields = [{ id: field.id, value: berlin.id }];
    await admin.save({ ownFields }).expect(200);
    const whole = await admin.remove(field.id).expect(409);
    expect(whole.body.error.details).toEqual([{ path: 'people', message: '1 person has "Site"' }]);
    const choice = await admin.change(field.id, { revision: 0, options: [oslo] }).expect(409);
    expect(choice.body.error.details).toEqual([
      { path: 'people', message: '1 person has "Berlin"' },
    ]);
    expect((await admin.read()).ownFields).toEqual(ownFields);
    // Once nobody has it, it can go.
    await admin.save({ ownFields: [{ id: field.id, value: null }] }).expect(200);
    await admin.remove(field.id).expect(204);
  });
});

it('an assistant is not told of them', async () => {
  const open = await admin.create({ name: 'Site', kind: 'text', managersSee: true });
  await admin.save({ ownFields: [{ id: open.id, value: 'Berlin' }] }).expect(200);
  const told = JSON.stringify(personTool.select?.(await admin.read()));
  expect(told).toContain(person);
  expect(told).not.toMatch(/Berlin|ownFields/);
});
