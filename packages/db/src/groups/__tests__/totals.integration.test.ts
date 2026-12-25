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
    expect(await countGroups(t.db, mine, search)).toBe(n);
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
