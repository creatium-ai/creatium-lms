import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, giveRoleRow, policy, roleRows, seedActor } from './people.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';
import {
  createGroupRoleMapping,
  deleteGroupRoleMapping,
  findGroupRoleMapping,
  updateGroupRoleMapping,
} from '../group-role-mappings.js';
import { type PeopleActor } from '../people/types.js';
import { mappingSource } from '../sign-in-groups.js';

const access = { ...policy('roles'), mayScope: (role: string) => role === 'manager' };
const authors = { groupPath: '/Operations', role: 'author' };
const MOVED = { refused: 'role_moved' };
let t: OpenTestDb;
let me: PeopleActor;
let id: string;

const add = async (): Promise<string> => {
  const made = await createGroupRoleMapping(t.db, me, access, authors);
  if ('refused' in made) {
    throw new Error(made.refused);
  }
  return made.id;
};
const change = (role: string, seenRole?: string) =>
  updateGroupRoleMapping(t.db, me, access, id, { role, seenRole });
const remove = (seenRole?: string) => deleteGroupRoleMapping(t.db, me, access, id, seenRole);
const roleNow = async () =>
  (await findGroupRoleMapping(t.db, me.organisationId, id))?.role ?? 'none';

beforeAll(async () => {
  t = await openTestDb();
});

beforeEach(async () => {
  me = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  id = await add();
});

afterAll(async () => {
  await t.close();
});

describe('a mapping whose role was changed since the sender saw it', () => {
  it('keeps the newer role, the grants it gave and its records', async () => {
    await change('manager');
    const person = await seedPerson(t.db, me.organisationId);
    await giveRoleRow(t.db, me.organisationId, person, 'manager', { source: mappingSource(id) });

    expect(await change('auditor', 'author')).toEqual(MOVED);
    expect(await remove('author')).toEqual(MOVED);

    expect(await roleNow()).toBe('manager');
    expect(await roleRows(t.db, person)).toHaveLength(1);
    expect(await auditAbout(t.db, id)).toHaveLength(2);
  });

  it('is not moved by a sender who renames the group only', async () => {
    await change('manager');
    const renamed = { groupPath: '/Support', seenRole: 'author' };
    expect(await updateGroupRoleMapping(t.db, me, access, id, renamed)).toEqual(MOVED);
  });

  it('takes the same change again as done, as its first answer may have been lost', async () => {
    await change('manager');
    expect(await change('manager', 'author')).toMatchObject({ id, role: 'manager' });
    expect(await auditAbout(t.db, id)).toHaveLength(2);
  });

  it('takes a role and a group sent together again as done only while both are there', async () => {
    const both = { groupPath: '/Support', role: 'manager', seenRole: 'author' };
    const send = () => updateGroupRoleMapping(t.db, me, access, id, both);
    expect(await send()).toMatchObject({ groupPath: '/Support', role: 'manager' });
    expect(await send()).toMatchObject({ groupPath: '/Support', role: 'manager' });

    await updateGroupRoleMapping(t.db, me, access, id, { groupPath: '/Training' });
    expect(await send()).toEqual(MOVED);

    const now = await findGroupRoleMapping(t.db, me.organisationId, id);
    expect(now).toMatchObject({ groupPath: '/Training', role: 'manager' });
    expect(await auditAbout(t.db, id)).toHaveLength(3);
  });
});

describe('a mapping that is as the sender saw it', () => {
  it('changes, and then goes, with the role that was there in the records', async () => {
    expect(await change('manager', 'author')).toMatchObject({ role: 'manager' });
    expect(await remove('manager')).toMatchObject({ id });
    expect(await roleNow()).toBe('none');
    const records = await auditAbout(t.db, id);
    expect(records.map(({ action, details }) => [action, details])).toEqual(
      expect.arrayContaining([
        [
          'group_role_mapping.updated',
          expect.objectContaining({ role: 'manager', previousRole: 'author' }),
        ],
        ['group_role_mapping.deleted', expect.objectContaining({ role: 'manager' })],
      ]),
    );
  });

  it('is written without a comparison for a sender who says nothing', async () => {
    expect(await change('manager')).toMatchObject({ role: 'manager' });
    expect(await remove()).toMatchObject({ id });
  });
});

it('leaves a mapping that was removed and made again to those who saw the new one', async () => {
  const before = id;
  await remove('author');
  const again = await add();
  expect(again).not.toBe(before);
  expect(await remove('author')).toEqual({ refused: 'not_found' });
  expect(await change('manager', 'author')).toEqual({ refused: 'not_found' });
  id = again;
  expect(await roleNow()).toBe('author');
});
