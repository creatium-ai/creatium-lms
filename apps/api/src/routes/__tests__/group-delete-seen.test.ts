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
const seenOf = ({ memberCount, lastAddedAt }: Group) => ({
  seenMembers: String(memberCount),
  seenLastAddedAt: lastAddedAt ?? 'none',
});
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
  it('says 409 at seenMembers when somebody came in, and deletes with what is there now', async () => {
    await join();
    const seen = seenOf(await read());
    await join();
    const res = await remove(seen);
    expect(res.status).toBe(409);
    const { error } = ErrorBody.parse(res.body);
    expect([error.code, error.details?.map(({ path }) => path)]).toEqual([
      'conflict',
      ['seenMembers'],
    ]);
    expect(await groupRow(t, id)).toBeDefined();
    expect((await remove(seenOf(await read()))).status).toBe(204);
  });

  it('takes the time as it was given out, and `none` for an empty group', async () => {
    expect(await read()).toMatchObject({ memberCount: 0, lastAddedAt: null });
    const empty = seenOf(await read());
    await join();
    expect((await remove({ seenLastAddedAt: empty.seenLastAddedAt })).status).toBe(409);
    const { seenLastAddedAt } = seenOf(await read());
    expect((await remove({ seenLastAddedAt })).status).toBe(204);
  });

  it('says 404 to another organisation, whatever number it guesses', async () => {
    const other = as(t, caller(await seedOrganisation(t.db), 'admin'));
    for (const seenMembers of ['0', '7']) {
      expect((await other.delete(`/groups/${id}?seenMembers=${seenMembers}`)).status).toBe(404);
    }
    expect(await groupRow(t, id)).toBeDefined();
  });

  it.each([{ seenMembers: '-1' }, { seenMembers: 'x' }, { seenLastAddedAt: 'x' }, { other: '1' }])(
    'refuses %o with 400',
    async (seen: Record<string, string>) => {
      expect((await remove(seen)).status).toBe(400);
    },
  );
});

it('says when the newest came in for one group only, not in the list', async () => {
  await join();
  const page = GroupsPage.parse((await admin().get('/groups')).body);
  expect(page.items.map(({ lastAddedAt }) => lastAddedAt)).toEqual([undefined]);
});
