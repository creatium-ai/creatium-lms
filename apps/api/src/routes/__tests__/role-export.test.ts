import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedUnit, type OpenTestDb } from '@open-lms/db/testing';
import { seedMappedRole } from '../../__tests__/mapped-role.js';
import { as, giveRoleRow, personRow, seedPrincipal, seedSignedIn } from '../../__tests__/people.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const PATH = '/roles/export';
const records = () =>
  t.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.action, 'role.exported'));

describe('the role assignment report', () => {
  it('keeps both sources of a company role and a separate grant over a team', async () => {
    const org = await seedOrganisation(t.db);
    const admin = await seedPrincipal(t, org, 'admin');
    const { userId, groupPath } = await seedMappedRole(t.db, org, 'manager');
    const { email } = (await personRow(t, userId))!;
    await giveRoleRow(t, org, userId, 'manager');
    const orgUnitId = await seedUnit(t.db, org, { name: '=East, "A"' });
    await t.db.insert(schema.roleAssignments).values({
      organisationId: org,
      userId,
      role: 'manager',
      orgUnitId,
    });
    await seedSignedIn(t, org);
    await seedPrincipal(t, await seedOrganisation(t.db), 'manager');

    const res = await as(t, admin).get(PATH).expect(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename=role-assignments.csv',
      'cache-control': 'no-store',
    });
    const [header, ...rows] = res.text.trimEnd().split('\r\n');
    expect(header).toBe(
      '\ufeff"Name","Email","Status","Role","Scope","Unit","Unit ID","Source","Group path"',
    );
    expect(rows).toHaveLength(4);
    const entries = (await records()).filter((row) => row.actorId === admin.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      organisationId: org,
      targetType: 'organisation',
      targetId: org,
      createdAt: expect.any(Date),
    });
    expect(entries[0]!.details).toEqual({ lines: '4' });
    const company = `"${email}","active","manager","Company-wide","",""`;
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${company},"Manual",""`),
        expect.stringContaining(`${company},"Sign-in group","${groupPath}"`),
        expect.stringContaining(
          `"${email}","active","manager","Team","'=East, ""A""","${orgUnitId}","Manual",""`,
        ),
        expect.stringContaining(`"${admin.email}","active","admin"`),
      ]),
    );
  });

  it('keeps a division grant but never shows a group path from another company', async () => {
    const org = await seedOrganisation(t.db);
    const admin = await seedPrincipal(t, org, 'it_admin');
    const orgUnitId = await seedUnit(t.db, org, { kind: 'division', name: 'West' });
    const [mapping] = await t.db
      .insert(schema.groupRoleMappings)
      .values({
        organisationId: await seedOrganisation(t.db),
        groupPath: '/Elsewhere',
        role: 'manager',
      })
      .returning();
    await t.db.insert(schema.roleAssignments).values({
      organisationId: org,
      userId: admin.id,
      role: 'manager',
      orgUnitId,
      source: `idp-group:${mapping.id}`,
    });
    const res = await as(t, admin).get(PATH).expect(200);
    expect(res.text).toContain(`"manager","Division","West","${orgUnitId}","Sign-in group",""`);
    expect(res.text).not.toContain(mapping.groupPath);
  });

  it.each(['manager', 'author', 'auditor'] as const)('refuses the %s role', async (role) => {
    const viewer = await seedPrincipal(t, await seedOrganisation(t.db), role);
    await as(t, viewer).get(PATH).expect(403);
    expect((await records()).some((row) => row.actorId === viewer.id)).toBe(false);
  });
});
