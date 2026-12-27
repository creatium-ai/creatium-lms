import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorBody, Group, GroupsPage } from '@open-lms/contracts';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { as, caller, groupRow, hold, seedGroup } from '../../__tests__/groups.js';

let t: OpenTestDb;
let org: string;
let id: string;

const admin = () => as(t, caller(org, 'admin'));
const join = async () =>
  hold(t, { organisationId: org, groupId: id, userId: await seedPerson(t.db, org) });
const read = async () => Group.parse((await admin().get(`/groups/${id}`)).body);
const seenNow = async () => ({ seenMembersHash: (await read()).membersHash! });
const remove = (seen: Record<string, string>) =>
  admin().delete(`/groups/${id}?${new URLSearchParams(seen)}`);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  id = await seedGroup(t, org);
});

describe('DELETE /groups/:id with the people that were seen', () => {
  it('says 409 at seenMembersHash when somebody came in, and deletes with what is there now', async () => {
    await join();
    const seen = await seenNow();
    await join();
    const res = await remove(seen);
    expect(res.status).toBe(409);
    const { error } = ErrorBody.parse(res.body);
    expect([error.code, error.details?.map(({ path }) => path)]).toEqual([
      'conflict',
      ['seenMembersHash'],
    ]);
    expect(await groupRow(t, id)).toBeDefined();
    expect((await remove(await seenNow())).status).toBe(204);
  });

  it('compares an empty group too', async () => {
    const empty = await seenNow();
    await join();
    expect((await remove(empty)).status).toBe(409);
  });

  it('says 404 to another organisation, whatever it says it saw', async () => {
    const other = as(t, caller(await seedOrganisation(t.db), 'admin'));
    for (const seen of [(await seenNow()).seenMembersHash, '0'.repeat(64)]) {
      expect((await other.delete(`/groups/${id}?seenMembersHash=${seen}`)).status).toBe(404);
    }
    expect(await groupRow(t, id)).toBeDefined();
  });

  it.each([
    { seenMembersHash: 'x' },
    { seenMembers: '0', seenLastAddedAt: 'none' },
    { other: '1' },
  ])('refuses %o with 400, and deletes nothing', async (seen: Record<string, string>) => {
    expect((await remove(seen)).status).toBe(400);
    expect(await groupRow(t, id)).toBeDefined();
  });
});

it('says what stands for the people for one group only, not in the list', async () => {
  await join();
  const page = GroupsPage.parse((await admin().get('/groups')).body);
  expect(page.items.map(({ membersHash }) => membersHash)).toEqual([undefined]);
});
