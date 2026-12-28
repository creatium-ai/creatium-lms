import { afterAll, beforeAll, expect, it } from 'vitest';
import { giveRoleRow } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { roleAssignmentsForExport } from '../role-export.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it('counts each source toward the limit and never returns a partial report', async () => {
  const org = await seedOrganisation(t.db);
  const person = await seedPerson(t.db, org);
  expect(await roleAssignmentsForExport(t.db, org, 1)).toEqual([]);
  await giveRoleRow(t.db, org, person, 'author');
  expect(await roleAssignmentsForExport(t.db, org, 1)).toHaveLength(1);
  await giveRoleRow(t.db, org, person, 'author', { source: 'scim' });
  expect(await roleAssignmentsForExport(t.db, org, 1)).toBeNull();
});
