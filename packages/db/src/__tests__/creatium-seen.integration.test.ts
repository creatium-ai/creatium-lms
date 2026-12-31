import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { findCreatiumKey, removeCreatiumKey, saveCreatiumKey } from '../creatium.js';
import { type PeopleActor } from '../people/types.js';
import { pageOf } from './audit-log.js';
import { policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const access = policy('roles');
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

const save = (lastFour: string, seenChangedAt?: Date | null) => {
  const key = { sealedKey: `sealed-${lastFour}`, sealedWith: 'k1', lastFour };
  return saveCreatiumKey(t.db, admin, access, { key, seenChangedAt });
};
const remove = (seenChangedAt?: Date | null) =>
  removeCreatiumKey(t.db, admin, access, seenChangedAt);
const stored = () => findCreatiumKey(t.db, org);
/** The time of the last change, read as a page reads it: written out and back. */
const changedAt = async () => new Date((await stored())?.changedAt.toISOString() ?? '');
const records = async () => (await pageOf(t.db, org)).events.length;

it('does not replace or remove a key someone else saved since it was seen', async () => {
  await save('0001');
  const seen = await changedAt();
  // Two changes need two times to tell apart.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await save('0002');
  const before = [await stored(), await records()];
  for (const old of [seen, null]) {
    expect(await save('0003', old)).toBe('moved');
    expect(await remove(old)).toBe('moved');
  }
  expect([await stored(), await records()]).toEqual(before);
});

it('does not put a key back from a page that saw the one that was removed', async () => {
  await save('0001');
  const seen = await changedAt();
  await remove();
  expect(await save('0002', seen)).toBe('moved');
  expect(await remove(seen)).toBe('not_found');
  expect(await stored()).toBeUndefined();
});

it('adds, replaces and removes a key that is as it was seen', async () => {
  expect(await save('0001', null)).toBe('saved');
  expect(await save('0002', await changedAt())).toBe('saved');
  expect(await remove(await changedAt())).toBe('done');
});

it('compares nothing for a sender who does not say what was seen', async () => {
  await save('0001');
  expect(await save('0002')).toBe('saved');
  expect(await remove()).toBe('done');
});
