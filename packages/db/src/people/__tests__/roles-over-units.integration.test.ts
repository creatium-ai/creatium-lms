import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { giveRoleRow } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { orgUnitMembers } from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { listPeople } from '../read.js';
import { rolesOverUnits } from '../roles-over-units.js';
import { type PeopleFilter } from '../types.js';

let t: OpenTestDb;
let org: string;
/** Operations with Depot below it, and Finance beside them. */
let units: { operations: string; depot: string; finance: string };
const ids: Record<string, string> = {};

const operationsOnly = (): UnitScope => ({ organisationId: org, units: [units.operations] });

/** Someone placed in Operations, who manages the units named. */
async function seedManager(name: string, over: string[], role = 'manager'): Promise<void> {
  ids[name] = await seedPerson(t.db, org, { displayName: name });
  await t.db
    .insert(orgUnitMembers)
    .values({ organisationId: org, orgUnitId: units.operations, userId: ids[name] });
  for (const orgUnitId of over) {
    await giveRoleRow(t.db, org, ids[name], role, { orgUnitId });
  }
}

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const operations = await seedUnit(t.db, org, { name: 'Operations' });
  const depot = await seedUnit(t.db, org, { name: 'Depot', parentId: operations });
  units = { operations, depot, finance: await seedUnit(t.db, org, { name: 'Finance' }) };
  await seedManager('Ada of both', [depot, units.finance]);
  await seedManager('Bo of Finance', [units.finance]);
  await seedManager('Cy the learner', []);
  await seedManager('Di of all', []);
  await giveRoleRow(t.db, org, ids['Di of all'], 'manager');
  await seedManager('Eli the auditor', [depot], 'auditor');
});

afterAll(async () => {
  await t.close();
});

const names = async (filter: Partial<PeopleFilter>, scope = wholeOrganisation(org)) =>
  (await listPeople(t.db, scope, { limit: 50, ...filter })).people.map(
    ({ displayName }) => displayName,
  );

describe('the roles people of a list hold over units', () => {
  const held = async (name: string, scope = wholeOrganisation(org)) =>
    (await rolesOverUnits(t.db, scope, Object.values(ids))).get(ids[name]);

  it('are named with their units, by name', async () => {
    expect(await held('Ada of both')).toEqual([
      {
        role: 'manager',
        items: [
          { id: units.depot, name: 'Depot' },
          { id: units.finance, name: 'Finance' },
        ],
        total: 2,
      },
    ]);
  });

  it('tell a manager of one unit no name and no number of another', async () => {
    expect(await held('Ada of both', operationsOnly())).toEqual([
      { role: 'manager', items: [{ id: units.depot, name: 'Depot' }], total: 1 },
    ]);
    expect(await held('Bo of Finance', operationsOnly())).toBeUndefined();
  });

  it('leave out a role across the organisation, and who holds none', async () => {
    expect(await held('Di of all')).toBeUndefined();
    expect(await held('Cy the learner')).toBeUndefined();
  });

  it('count a unit once, however many sources gave the role', async () => {
    await giveRoleRow(t.db, org, ids['Bo of Finance'], 'manager', {
      orgUnitId: units.finance,
      source: 'idp-group:1',
    });
    expect((await held('Bo of Finance'))?.[0]?.total).toBe(1);
  });

  it('name the first three units, and count them all', async () => {
    const more = await Promise.all(
      ['A1', 'A2', 'A3', 'A4'].map((name) => seedUnit(t.db, org, { name })),
    );
    await seedManager('Flo of four', more);
    const [role] = (await held('Flo of four')) ?? [];
    expect(role?.items.map(({ name }) => name)).toEqual(['A1', 'A2', 'A3']);
    expect(role?.total).toBe(4);
  });

  it('are not read for nobody', async () => {
    expect(await rolesOverUnits(t.db, wholeOrganisation(org), [])).toEqual(new Map());
  });
});

describe('the role filter', () => {
  it('finds who manages everything, and with overUnits who manages a unit too', async () => {
    expect(await names({ role: 'manager' })).toEqual(['Di of all']);
    expect(await names({ role: 'manager', overUnits: true })).toEqual(
      expect.arrayContaining(['Ada of both', 'Bo of Finance', 'Di of all']),
    );
    expect(await names({ role: 'manager', overUnits: true })).not.toContain('Eli the auditor');
  });

  it('gives nobody away who manages only a unit the caller may not see', async () => {
    const found = await names({ role: 'manager', overUnits: true }, operationsOnly());
    expect(found).toEqual(['Ada of both', 'Di of all']);
  });

  it('counts only the roles the caller may see when it asks for people without one', async () => {
    expect(await names({ noRole: true })).toEqual(['Cy the learner']);
    expect(await names({ noRole: true }, operationsOnly())).toEqual([
      'Bo of Finance',
      'Cy the learner',
      'Flo of four',
    ]);
  });
});
