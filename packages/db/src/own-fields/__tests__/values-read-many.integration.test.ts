import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { type OwnFieldRow } from '../types.js';
import { holdersOf, ownValuesOfMany } from '../values-read-many.js';
import { writeValuesOfMany } from '../values-write-many.js';
import { madeField } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;
let badge: OwnFieldRow;
let ada: string;
let bo: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const give = (field: OwnFieldRow, of: Record<string, string | number>) =>
  t.db.transaction((tx) => {
    const given = Object.entries(of).map(([userId, value]) => ({ userId, value }));
    return writeValuesOfMany(tx, admin.organisationId, new Map([[field.id, given]]));
  });

beforeEach(async () => {
  const org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'admin');
  badge = await madeField(t.db, admin, { isUnique: true });
  [ada, bo] = [await seedPerson(t.db, org), await seedPerson(t.db, org)];
  await give(badge, { [ada]: 'Ab-1', [bo]: 'b' });
});

it('says who has a text in any letter case, and which texts are the same', async () => {
  const texts = ['AB-1', 'ab-1', 'É', 'free'];
  const held = await holdersOf(t.db, admin.organisationId, badge.id, texts);
  expect(held.get('AB-1')).toEqual({ same: 'ab-1', userId: ada });
  expect(held.get('ab-1')).toEqual({ same: 'ab-1', userId: ada });
  expect(held.get('free')).toEqual({ same: 'free', userId: null });
  expect(held.size).toBe(texts.length);
});

it('says nothing of another company', async () => {
  const other = await seedOrganisation(t.db);
  expect((await holdersOf(t.db, other, badge.id, ['b'])).get('b')?.userId).toBeNull();
  expect((await ownValuesOfMany(t.db, other, [ada], [badge.id])).size).toBe(0);
});

it('reads only the people and the fields that are asked for', async () => {
  const hours = await madeField(t.db, admin, { kind: 'number' });
  await give(hours, { [ada]: 38.5 });
  const { organisationId } = admin;
  const one = await ownValuesOfMany(t.db, organisationId, [ada], [badge.id, hours.id]);
  expect([...one.keys()]).toEqual([ada]);
  expect(Object.fromEntries(one.get(ada) ?? [])).toEqual({ [badge.id]: 'Ab-1', [hours.id]: 38.5 });
  const both = await ownValuesOfMany(t.db, organisationId, [ada, bo], [hours.id]);
  expect([...both.keys()]).toEqual([ada]);
  expect((await ownValuesOfMany(t.db, organisationId, [], [badge.id])).size).toBe(0);
});
