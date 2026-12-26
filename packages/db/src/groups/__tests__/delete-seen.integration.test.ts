import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedGroup } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents, groupMembers } from '../../schema.js';
import {
  addMembersByHand,
  deleteGroupByHand,
  findGroupToChange,
  removeMembersByHand,
} from '../index.js';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
});

const person = () => seedPerson(t.db, org, { status: 'active' });
const add = (id: string, ...people: string[]) => addMembersByHand(t.db, actor, id, people);
const takeOut = (id: string, ...people: string[]) => removeMembersByHand(t.db, actor, id, people);
const seenNow = async (id: string) => (await findGroupToChange(t.db, org, id))?.membersHash;
const deletions = async () => {
  const rows = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
  return rows.filter(({ action }) => action === 'group.deleted').map(({ details }) => details);
};

describe('deleting a group whose people changed since it was seen', () => {
  let id: string;
  let ada: string;
  let seen: string | undefined;

  beforeEach(async () => {
    id = await seedGroup(t.db, org, { name: 'Wardens' });
    ada = await person();
    await add(id, ada, await person());
    seen = await seenNow(id);
  });

  it.each([
    ['somebody came in', async () => void (await add(id, await person()))],
    ['somebody left', async () => void (await takeOut(id, ada))],
    [
      'one left and another came in',
      async () => {
        await takeOut(id, ada);
        await add(id, await person());
      },
    ],
  ])('leaves it when %s, and has no record', async (_, change) => {
    await change();
    expect(await deleteGroupByHand(t.db, actor, id, seen)).toBe('members_moved');
    expect(await findGroupToChange(t.db, org, id)).toBeDefined();
    expect(await deletions()).toEqual([]);
    expect(await deleteGroupByHand(t.db, actor, id, await seenNow(id))).toBe('deleted');
  });

  it('deletes it when the same people are in it, however else they are held', async () => {
    await t.db
      .insert(groupMembers)
      .values({ organisationId: org, groupId: id, userId: ada, source: 'scim' });
    expect(await deleteGroupByHand(t.db, actor, id, seen)).toBe('deleted');
    expect(await deletions()).toEqual([{ name: 'Wardens', members: '2' }]);
  });

  it('deletes it when one left and came back, as they are the people who were seen', async () => {
    await takeOut(id, ada);
    await add(id, ada);
    expect(await deleteGroupByHand(t.db, actor, id, seen)).toBe('deleted');
  });

  it('is not taken in by the same number of people in another group', async () => {
    const other = await seedGroup(t.db, org);
    await add(other, ada, await person());
    expect(await deleteGroupByHand(t.db, actor, other, seen)).toBe('members_moved');
  });

  it('compares nothing for a caller who does not say what they saw', async () => {
    await add(id, await person());
    expect(await deleteGroupByHand(t.db, actor, id)).toBe('deleted');
  });

  it('says first what no other people would change', async () => {
    const synced = await seedGroup(t.db, org, { source: 'scim' });
    const old = '0'.repeat(64);
    expect(await deleteGroupByHand(t.db, actor, synced, old)).toBe('not_manual');
    expect(await deleteGroupByHand(t.db, actor, crypto.randomUUID(), old)).toBe('not_found');
  });
});

it('compares an empty group too', async () => {
  const id = await seedGroup(t.db, org);
  const seen = await seenNow(id);
  expect(seen).toMatch(/^[0-9a-f]{64}$/);
  await add(id, await person());
  expect(await deleteGroupByHand(t.db, actor, id, seen)).toBe('members_moved');
  const [left] = await t.db.select().from(groupMembers).where(eq(groupMembers.groupId, id));
  expect(left).toBeDefined();
});
