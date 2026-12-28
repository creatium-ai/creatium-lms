import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { meetAt, openRealWorld, POSTGRES_URL, type RealWorld } from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';

const { auditEvents, groupRoleMappings, orgUnitMembers, orgUnits, roleAssignments } = schema;

describe.skipIf(!POSTGRES_URL)(
  'a team that is deleted at the moment something is put on it',
  () => {
    let world: RealWorld;
    let one: Actor;
    let two: Actor;
    let unitId: string;
    let personId: string;

    beforeAll(async () => {
      world = await openRealWorld('unit_goes');
    });
    afterAll(() => world.close());
    beforeEach(async () => {
      [one, two] = await world.twoAdmins();
      personId = await seedPerson(world.db, one.organisationId, { status: 'active' });
      const team = { name: crypto.randomUUID(), kind: 'team', parentId: null };
      unitId = (await one.call('post', '/org-units', team)).body.id;
    });

    const unit = () => `/org-units/${unitId}`;
    const remove = () => one.call('delete', unit());
    const put = {
      person: () => two.call('put', `${unit()}/members/${personId}`),
      role: () => two.call('put', `${unit()}/roles/manager/people/${personId}`),
      mapping: () => {
        const grant = { groupPath: `/${unitId}`, role: 'manager', orgUnitId: unitId };
        return two.call('post', '/admin/group-role-mappings', grant);
      },
      team: () => two.call('post', '/org-units', { name: 'Below', kind: 'team', parentId: unitId }),
    };
    const KINDS = ['person', 'role', 'mapping', 'team'] as const;
    async function left() {
      const { db } = world;
      return {
        units: await db.$count(orgUnits, eq(orgUnits.id, unitId)),
        on:
          (await db.$count(orgUnitMembers, eq(orgUnitMembers.orgUnitId, unitId))) +
          (await db.$count(roleAssignments, eq(roleAssignments.orgUnitId, unitId))) +
          (await db.$count(groupRoleMappings, eq(groupRoleMappings.orgUnitId, unitId))) +
          (await db.$count(orgUnits, eq(orgUnits.parentId, unitId))),
      };
    }

    it.each(KINDS)('stays when a %s came first', async (kind) => {
      const [placed, removed] = await meetAt(world.real, 'audit_events', [put[kind], remove]);

      expect(placed.status).toBeLessThan(300);
      expect(removed.status).toBe(409);
      expect(await left()).toEqual({ units: 1, on: 1 });
    });

    it.each(KINDS)('is gone when a %s came second, and nothing hangs on it', async (kind) => {
      const [removed, placed] = await meetAt(world.real, 'audit_events', [remove, put[kind]]);

      expect(removed.status).toBeLessThan(300);
      expect([400, 404, 409]).toContain(placed.status);
      expect(await left()).toEqual({ units: 0, on: 0 });
    });

    it('has a person once who is put there twice', async () => {
      const sent = await meetAt(world.real, 'audit_events', [put.person, put.person]);

      expect(sent.map(({ status }) => status < 300)).toEqual([true, true]);
      expect((await left()).on).toBe(1);
      expect(await world.db.$count(auditEvents, eq(auditEvents.targetId, personId))).toBe(1);
    });
  },
);
