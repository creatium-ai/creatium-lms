import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  auditAbout,
  giveRoleRow,
  policy,
  seedActor,
  seedSignedIn,
} from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { findPerson } from '../read.js';
import { removeReviewedRoles } from '../reviewed-roles.js';

let t: OpenTestDb;
const rules = { ...policy('roles'), keptRoles: ['admin', 'it_admin'] };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

async function bothGrants(org: string) {
  const id = await seedSignedIn(t.db, org);
  for (const role of rules.keptRoles) {
    await giveRoleRow(t.db, org, id, role);
  }
  return { id, review: await grantsOf(org, id) };
}

async function grantsOf(org: string, id: string) {
  const { roles = [] } = (await findPerson(t.db, wholeOrganisation(org), id, [])) ?? {};
  return Object.fromEntries(roles.map(({ role, manualGrant }) => [role, manualGrant ?? null]));
}

it('keeps the last active holder even when both grants are removed together', async () => {
  const organisationId = await seedOrganisation(t.db);
  const { id, review } = await bothGrants(organisationId);
  const other = await seedPerson(t.db, organisationId);
  await giveRoleRow(t.db, organisationId, other, 'it_admin');
  const actor = { organisationId, id: other, requestId: 'last-admin-review' };

  expect(await removeReviewedRoles(t.db, actor, rules, id, review)).toEqual({
    ok: false,
    refused: 'last_holder',
  });
  expect(await grantsOf(organisationId, id)).toEqual(review);
  expect(await auditAbout(t.db, id)).toEqual([]);
});

it('rolls back both grant removals and their audit records if the second audit fails', async () => {
  const org = await seedOrganisation(t.db);
  const actor = await seedActor(t.db, org, 'it_admin');
  const { id, review } = await bothGrants(org);
  await t.db
    .execute(sql`create function refuse_second_role_review() returns trigger language plpgsql as
    $$ begin raise exception 'no review record'; end $$`);
  await t.db.execute(sql`create trigger refuse_second_role_review before insert on audit_events
    for each row when (new.action = 'role.removed' and new.details->>'role' = 'it_admin')
    execute function refuse_second_role_review()`);

  try {
    await expect(removeReviewedRoles(t.db, actor, rules, id, review)).rejects.toThrow(
      /audit_events/,
    );
    expect(await grantsOf(org, id)).toEqual(review);
    expect(await auditAbout(t.db, id)).toEqual([]);
  } finally {
    await t.db.execute(sql`drop trigger refuse_second_role_review on audit_events`);
  }
});
