import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GroupMembersPage, GroupsPage } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { as, caller, hold, seedGroup } from '../../__tests__/groups.js';
import { type Principal } from '../../auth/principal.js';

let t: OpenTestDb;
let reader: Principal;
let learner: Principal;
let stranger: Principal;
let group: string;

beforeAll(async () => {
  t = await openTestDb();
  const org = await seedOrganisation(t.db);
  const other = await seedOrganisation(t.db);
  [reader, learner, stranger] = [caller(org, 'manager'), caller(org), caller(other, 'admin')];
  for (const name of ['Sales Oslo', 'Sales Lima', 'Support']) {
    await seedGroup(t, org, { name });
    await seedGroup(t, other, { name });
  }
  group = await seedGroup(t, org, { name: 'Wardens' });
  for (const displayName of ['Ana Reyes', 'Ben Reyes', 'Cara Lind']) {
    const userId = await seedPerson(t.db, org, { displayName });
    await hold(t, { organisationId: org, groupId: group, userId });
  }
});
afterAll(() => t.close());

const LISTS = [
  ['groups', () => '/groups', GroupsPage, 4, 'sales'],
  ['members of a group', () => `/groups/${group}/members`, GroupMembersPage, 3, 'reyes'],
] as const;

describe.each(LISTS)('how many %s there are', (_name, path, Page, all, search) => {
  const pageFor = async (query: string) => {
    const res = await as(t, reader).get(`${path()}${query}`);
    expect(res.status).toBe(200);
    return Page.parse(res.body);
  };

  it('is the same on every page', async () => {
    const first = await pageFor('?limit=2&total=true');
    const second = await pageFor(`?limit=2&total=true&cursor=${first.nextCursor}`);
    expect([first.items.length, first.total]).toEqual([2, all]);
    expect(second.total).toBe(all);
  });

  it('is counted with the search', async () => {
    expect((await pageFor(`?limit=1&total=true&q=${search}`)).total).toBe(2);
    expect((await pageFor('?limit=1&total=true&q=nobody')).total).toBe(0);
  });

  it('is not counted for a client that does not ask', async () => {
    expect(await pageFor('')).not.toHaveProperty('total');
  });

  it('is not told to someone who may not see people', async () => {
    const res = await as(t, learner).get(`${path()}?total=true`);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('total');
  });
});

it('does not say how many people a group of another organisation has', async () => {
  const res = await as(t, stranger).get(`/groups/${group}/members?total=true`);
  expect(res.status).toBe(404);
});
