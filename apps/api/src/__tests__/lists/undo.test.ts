import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { openCase } from './undo.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const count = () => t.db.$count(schema.organisations);

it('takes back what happened in a case', async () => {
  await seedOrganisation(t.db);
  const undo = await openCase(t.db);
  await t.db.delete(schema.organisations);
  expect(await count()).toBe(0);
  await undo();
  expect(await count()).toBe(1);
});

it('says so when something in a case was committed', async () => {
  const undo = await openCase(t.db);
  await t.db.transaction((tx) => seedOrganisation(tx as unknown as OpenTestDb['db']));
  await expect(undo()).rejects.toThrow('Something in this case was committed');
});
