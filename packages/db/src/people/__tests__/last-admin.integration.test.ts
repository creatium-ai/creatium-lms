import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { giveRoleRow, policy, roleRows, seedActor, seedSignedIn } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { listPeople } from '../read.js';
import { removeRole } from '../roles.js';
import { deactivatePerson } from '../status.js';
import { type PeopleActor, type PeoplePolicy } from '../types.js';

const ADMINS = ['it_admin', 'admin'];
const LAST = { ok: false, refused: 'last_holder' };
// Lets everything through but the last admin, which the database alone can count.
const rules: PeoplePolicy = {
  ...policy('roles'),
  mayAct: () => true,
  mayManage: () => true,
  mayAssign: () => true,
  keptRoles: ADMINS,
};

let t: OpenTestDb;
let org: string;
let actor: PeopleActor;

async function admin(role: string, signedIn = true): Promise<string> {
  const id = await (signedIn ? seedSignedIn(t.db, org) : seedPerson(t.db, org));
  await giveRoleRow(t.db, org, id, role);
  return id;
}

beforeAll(async () => {
  t = await openTestDb();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = await seedActor(t.db, org, 'manager');
});

afterAll(async () => {
  await t.close();
});

describe.each([
  ['it_admin', 'admin'],
  ['admin', 'it_admin'],
])('the last %s', (role, other) => {
  it(`can leave once someone with ${other} signed in`, async () => {
    const id = await admin(role);
    await admin(other);
    expect(await deactivatePerson(t.db, actor, rules, id)).toMatchObject({ ok: true });
  });

  it(`can lose the role once someone with ${other} signed in`, async () => {
    const id = await admin(role);
    await admin(other);
    expect(await removeRole(t.db, actor, rules, id, role)).toMatchObject({ ok: true });
    expect(await roleRows(t.db, id)).toEqual([]);
  });

  it(`stays while whoever holds ${other} never signed in`, async () => {
    const id = await admin(role);
    await admin(other, false);
    expect(await deactivatePerson(t.db, actor, rules, id)).toEqual(LAST);
    expect(await removeRole(t.db, actor, rules, id, role)).toEqual(LAST);
  });

  it(`gives up one of the two roles, but not both`, async () => {
    const id = await admin(role);
    await giveRoleRow(t.db, org, id, other);
    expect(await removeRole(t.db, actor, rules, id, role)).toMatchObject({ ok: true });
    expect(await removeRole(t.db, actor, rules, id, other)).toEqual(LAST);
  });
});

describe('the people who hold any of some roles', () => {
  it('lists both kinds of admin once each, and nobody else', async () => {
    const both = await admin('it_admin');
    await giveRoleRow(t.db, org, both, 'admin');
    const one = await admin('admin');

    const filter = { limit: 50, role: ADMINS };
    const { people } = await listPeople(t.db, wholeOrganisation(org), filter);

    expect(people.map(({ id }) => id).sort()).toEqual([both, one].sort());
  });
});
