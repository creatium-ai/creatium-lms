import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openCountingDb, seedGroup, seedMember, type CountingDb } from '../../__tests__/groups.js';
import { seedOrganisation, seedPerson } from '../../__tests__/test-db.js';
import { countGroupMembers, countGroups, listGroupMembers, listGroups } from '../index.js';

let t: CountingDb;
let mine: string;
let theirs: string;

beforeAll(async () => {
  t = await openCountingDb();
  mine = await seedOrganisation(t.db);
  theirs = await seedOrganisation(t.db);
});
afterAll(() => t.close());

describe('how many groups there are', () => {
  beforeAll(async () => {
    for (const name of ['Sales Oslo', 'Sales Lima', 'Support', '100% club']) {
      await seedGroup(t.db, mine, { name });
      await seedGroup(t.db, theirs, { name });
    }
  });

  it.each([
    [undefined, 4],
    ['sales', 2],
    ['%', 1],
    ['nobody', 0],
  ])('is what the list has for the search %j, of this organisation only', async (search, n) => {
    const { groups } = await listGroups(t.db, mine, { search, limit: 100 });
    expect(groups).toHaveLength(n);
    expect(await countGroups(t.db, mine, { search })).toBe(n);
  });
});

describe('only the groups made by hand', () => {
  let org: string;
  const byHand = { source: 'manual' };

  beforeAll(async () => {
    org = await seedOrganisation(t.db);
    for (let n = 0; n < 5; n += 1) {
      const source = 'scim';
      await seedGroup(t.db, org, { name: `A synced ${n}`, source, sourceId: `s${n}` });
    }
    for (const name of ['Book club', 'Wardens A', 'Wardens B']) {
      await seedGroup(t.db, org, { name });
    }
  });

  it('fill a page of their own when the first names are all synced', async () => {
    const first = await listGroups(t.db, org, { ...byHand, limit: 2 });
    expect(first.groups.map(({ name }) => name)).toEqual(['Book club', 'Wardens A']);
    const after = first.next ?? undefined;
    const second = await listGroups(t.db, org, { ...byHand, limit: 2, after });
    expect(second).toMatchObject({ groups: [{ name: 'Wardens B' }], next: null });
  });

  it('are found by name, and counted', async () => {
    const synced = await listGroups(t.db, org, { ...byHand, search: 'synced', limit: 5 });
    expect(synced).toEqual({ groups: [], next: null });
    expect(await countGroups(t.db, org, byHand)).toBe(3);
    expect(await countGroups(t.db, org, { ...byHand, search: 'wardens' })).toBe(2);
  });
});

describe('how many people a group has', () => {
  let group: string;

  beforeAll(async () => {
    group = await seedGroup(t.db, mine, { name: 'Wardens' });
    const other = await seedGroup(t.db, mine, { name: 'Others' });
    const add = async (groupId: string, displayName: string): Promise<string> => {
      const userId = await seedPerson(t.db, mine, { displayName });
      await seedMember(t.db, { organisationId: mine, groupId, userId });
      return userId;
    };
    const twice = await add(group, 'Ana Reyes');
    await seedMember(
      t.db,
      { organisationId: mine, groupId: group, userId: twice },
      { source: 'rule', sourceId: 'r1' },
    );
    await add(group, 'Ben Reyes');
    await add(group, 'Cara Lind');
    await add(other, 'Dan Reyes');
  });

  it.each([
    [undefined, 3],
    ['reyes', 2],
    ['nobody', 0],
  ])('is what the list has for the search %j, each person once', async (search, n) => {
    const page = await listGroupMembers(t.db, mine, group, { search, limit: 100 });
    expect(page?.members).toHaveLength(n);
    expect(await countGroupMembers(t.db, mine, group, search)).toBe(n);
  });

  it('is nobody for a group of another organisation', async () => {
    expect(await countGroupMembers(t.db, theirs, group)).toBe(0);
  });
});
