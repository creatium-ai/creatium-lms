import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openCountingDb, seedGroup, type CountingDb } from '../../__tests__/groups.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { countGroups, listGroups } from '../index.js';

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
