import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OWN_FIELD_LIMITS } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { PERSON, signedInAs, testApp, type TestApp } from '../../__tests__/test-app.js';
import { allows } from '../../http/route.js';
import { registerOwnFieldRoutes } from '../own-fields.js';

const TEXT = { name: 'Employee number', kind: 'text' };
const LIST = { name: 'Cost center', kind: 'choice', options: ['Sales', 'IT'] };

let t: OpenTestDb;
let app: TestApp['app'];
let api: TestApp['api'];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  const organisationId = await seedOrganisation(t.db);
  const id = await seedPerson(t.db, organisationId);
  ({ app, api } = testApp(
    (routes) => registerOwnFieldRoutes(routes, () => t.db),
    signedInAs({ ...PERSON, id, organisationId, permissions: ['org.manage'] }),
  ));
});

const create = (body: object) => request(app).post('/own-fields').send(body);
const change = (id: string, body: object) => request(app).patch(`/own-fields/${id}`).send(body);
const answer = async () => (await request(app).get('/own-fields').expect(200)).body;
const list = async () => (await answer()).items;
/** The parts of the request that an error names. */
const paths = ({ body }: request.Response): string[] =>
  (body.error.details ?? []).map(({ path }: { path: string }) => path);

it('makes, lists, changes, orders and deletes fields', async () => {
  const { body: text } = await create({ ...TEXT, isUnique: true }).expect(201);
  const { body: cost } = await create(LIST).expect(201);
  expect(text).toEqual({
    ...TEXT,
    id: expect.any(String),
    about: 'person',
    options: [],
    isUnique: true,
    managersSee: false,
    revision: 0,
  });
  expect(await list()).toEqual([text, cost]);

  const { body: renamed } = await change(text.id, { revision: 0, name: 'Number' }).expect(200);
  expect(renamed).toEqual({ ...text, name: 'Number', revision: 1 });

  const order = await request(app)
    .put('/own-fields/order')
    .send({ seenOrder: (await answer()).order, ids: [cost.id, text.id] })
    .expect(200);
  expect(order.body.items).toEqual([cost, renamed]);
  expect(order.body).toEqual(await answer());

  await request(app).delete(`/own-fields/${cost.id}`).query({ revision: 0 }).expect(204);
  expect(await list()).toEqual([renamed]);
});

describe('what is refused', () => {
  it('a name that is taken, or that the LMS uses itself', async () => {
    const { body: field } = await create(TEXT).expect(201);
    expect(paths(await create({ ...TEXT, name: 'EMPLOYEE number' }).expect(409))).toEqual([
      'body.name',
    ]);
    expect(paths(await create({ ...TEXT, name: 'Job title' }).expect(400))).toEqual(['body.name']);
    const renamed = await change(field.id, { revision: 0, name: 'Manager' }).expect(400);
    expect(paths(renamed)).toEqual(['body.name']);
    expect(await list()).toEqual([field]);
  });

  it('one field more than the limit', async () => {
    for (let made = 0; made < OWN_FIELD_LIMITS.fields; made += 1) {
      await create({ ...TEXT, name: `Field ${made}` }).expect(201);
    }
    const refused = await create(TEXT).expect(409);
    expect(paths(refused)).toEqual(['limit']);
    expect(refused.body.error.message).toContain(String(OWN_FIELD_LIMITS.fields));
  });

  it('a change, an order or a deletion made from what is no longer so', async () => {
    const { body: field } = await create(TEXT).expect(201);
    await change(field.id, { revision: 0, managersSee: true }).expect(200);
    await change(field.id, { revision: 0, name: 'Number' }).expect(409);
    const gone = randomUUID();
    await request(app)
      .put('/own-fields/order')
      .send({ seenOrder: (await answer()).order, ids: [gone] })
      .expect(409);
    await request(app).delete(`/own-fields/${field.id}`).query({ revision: 0 }).expect(409);
    expect(await list()).toEqual([{ ...field, managersSee: true, revision: 1 }]);
  });

  it('a choice that is not there, or for a field that is no list', async () => {
    const { body: text } = await create(TEXT).expect(201);
    const { body: cost } = await create(LIST).expect(201);
    const options = [{ id: randomUUID(), name: 'HR' }];
    const missing = await change(cost.id, { revision: 0, options }).expect(409);
    expect(paths(missing)).toEqual(['body.options']);
    await change(text.id, { revision: 0, options: [{ key: randomUUID(), name: 'HR' }] }).expect(
      400,
    );
  });

  it('an order of the second admin who saw the same as the first', async () => {
    const made = [];
    for (const name of ['A', 'B', 'C']) {
      made.push((await create({ ...TEXT, name }).expect(201)).body.id);
    }
    const [a, b, c] = made;
    const { order: seenOrder } = await answer();
    const order = (ids: string[]) => request(app).put('/own-fields/order').send({ seenOrder, ids });
    await order([b, a, c]).expect(200);
    await order([a, c, b]).expect(409);
    await order([b, a, c]).expect(200);
    expect((await list()).map(({ id }: { id: string }) => id)).toEqual([b, a, c]);
  });

  it('a field that was made, and deleted by somebody else, when it is asked for again', async () => {
    const given = { ...TEXT, key: randomUUID() };
    const { body: field } = await create(given).expect(201);
    expect((await create(given).expect(201)).body).toEqual(field);
    await request(app).delete(`/own-fields/${field.id}`).query({ revision: 0 }).expect(204);
    const refused = await create(given).expect(409);
    expect(refused.body.error.message).toBe(
      'This field was deleted meanwhile. Nothing was created',
    );
    expect(await list()).toEqual([]);
  });

  it('another field with the key of one already made', async () => {
    const given = { ...TEXT, key: randomUUID() };
    const { body: field } = await create(given).expect(201);
    expect(paths(await create({ ...given, name: 'Number' }).expect(409))).toEqual([
      'own_field.made_otherwise',
    ]);
    expect(await list()).toEqual([field]);
  });

  it('a deletion that does not say what was seen', async () => {
    const { body: field } = await create(TEXT).expect(201);
    await request(app).delete(`/own-fields/${field.id}`).expect(400);
    expect(await list()).toEqual([field]);
  });

  it('a field nobody has', async () => {
    await change(randomUUID(), { revision: 0, name: 'Number' }).expect(404);
    const nobodys = request(app).delete(`/own-fields/${randomUUID()}`);
    await nobodys.query({ revision: 0 }).expect(404);
  });
});

it('is only for those who manage the organization, but for the list of fields', () => {
  expect(api.routes).toHaveLength(5);
  const admin = { ...PERSON, permissions: ['org.manage' as const] };
  expect(api.routes.every(({ access }) => allows(access, admin))).toBe(true);
  const reader = { ...PERSON, permissions: ['people.manage' as const, 'people.read' as const] };
  const open = api.routes.filter(({ access }) => allows(access, reader));
  expect(open.map(({ method, path }) => `${method} ${path}`)).toEqual(['get /own-fields']);
});
