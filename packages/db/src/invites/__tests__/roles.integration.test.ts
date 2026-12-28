import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { heldAfterFirstCall } from '../../__tests__/held-db.js';
import { auditAbout, roleRows, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, seedUnit } from '../../__tests__/test-db.js';
import { bootstrapFirstAdmin } from '../../first-admin.js';
import { giveRole, removeRole } from '../../people/roles.js';
import { type PeopleActor } from '../../people/types.js';
import { giveUnitRoleAs } from '../../people/unit-role-changes.js';
import { createInvites } from '../create.js';
import { findOpenInvite, invitesOf } from '../read.js';
import {
  batchOf,
  inviteOne,
  inviteRows,
  later,
  MINUTE_MS,
  NOW,
  openWorld,
  RULES,
  seedScene,
  type World,
} from './world.js';

let w: World;
let org: string;
let inviter: PeopleActor;
let admin: PeopleActor;

beforeAll(async () => {
  w = await openWorld();
  org = await seedOrganisation(w.db);
  inviter = await seedActor(w.db, org, 'admin');
  admin = await seedActor(w.db, org, 'admin');
});

afterAll(async () => {
  await w.close();
});

describe('a role given after the invite', () => {
  it('ends the invite and records who changed it alongside the role', async () => {
    const { personId, tokenHash } = await inviteOne(w.db, inviter, { role: 'author' });

    const given = await giveRole(w.db, admin, RULES.roles, personId, 'admin');

    expect(given).toMatchObject({ ok: true, person: { status: 'invited', hasSignedIn: false } });
    expect(await findOpenInvite(w.db, tokenHash, NOW)).toBeUndefined();
    expect(await inviteRows(w.db, personId)).toMatchObject([{ cancelledAt: expect.any(Date) }]);
    expect((await invitesOf(w.db, org, [personId])).size).toBe(0);
    const events = (await auditAbout(w.db, personId)).filter((e) => e.actorId === admin.id);
    expect(events).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        action: 'person.updated',
        requestId: admin.requestId,
        details: { changed: ['invite'] },
      }),
    );
    expect(events).toContainEqual(expect.objectContaining({ action: 'role.given' }));
  });

  it('also ends the invite for a role over one team', async () => {
    const { personId, tokenHash } = await inviteOne(w.db, inviter);
    const unitId = await seedUnit(w.db, org);

    const given = await giveUnitRoleAs(w.db, admin, RULES.roles, {
      userId: personId,
      unitId,
      role: 'manager',
    });

    expect(given).toMatchObject({ created: true });
    expect(await findOpenInvite(w.db, tokenHash, NOW)).toBeUndefined();
    const events = (await auditAbout(w.db, personId)).filter((e) => e.actorId === admin.id);
    expect(events.map((e) => e.action).sort()).toEqual(['person.updated', 'unit.role_given']);
  });

  it('never reads a later role through a link being opened', async () => {
    const { db, close } = await openTestDb();
    try {
      const by = await seedScene(db);
      const { personId, tokenHash } = await inviteOne(db, by.admin);
      const held = heldAfterFirstCall(db);
      const opening = findOpenInvite(held.db, tokenHash, NOW);

      await Promise.race([held.holding, opening]);
      const given = await giveRole(db, by.itAdmin, RULES.roles, personId, 'it_admin');
      held.release();

      expect(given.ok).toBe(true);
      expect(await opening).toMatchObject({ personId, roles: [] });
    } finally {
      await close();
    }
  });

  it('ends an existing invite when setup gives the first IT admin role', async () => {
    const { personId, email, tokenHash } = await inviteOne(w.db, inviter);
    const first = { email, organisationName: 'School', role: 'it_admin', adminRoles: ['it_admin'] };

    expect(await bootstrapFirstAdmin(w.db, first)).toBe('granted');

    expect(await findOpenInvite(w.db, tokenHash, NOW)).toBeUndefined();
    const system = (await auditAbout(w.db, personId)).filter((e) => e.actorId === null);
    expect(system).toHaveLength(2);
    expect(system).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'person.updated', details: { changed: ['invite'] } }),
        expect.objectContaining({ action: 'role.given', details: { role: 'it_admin' } }),
      ]),
    );
  });

  it('keeps the link for a duplicate, a refused role and a removal', async () => {
    const { personId, tokenHash } = await inviteOne(w.db, inviter, { role: 'author' });

    await giveRole(w.db, admin, RULES.roles, personId, 'author');
    await giveRole(w.db, admin, RULES.roles, personId, 'it_admin');
    await removeRole(w.db, admin, RULES.roles, personId, 'author');

    expect(await findOpenInvite(w.db, tokenHash, NOW)).toMatchObject({ personId, roles: [] });
    const events = (await auditAbout(w.db, personId)).filter((e) => e.actorId === admin.id);
    expect(events.map((e) => e.action)).toEqual(['role.removed']);
  });

  it('keeps the link if recording the role fails', async () => {
    const { personId, tokenHash } = await inviteOne(w.db, inviter);

    await expect(giveRole(w.db, admin, RULES.roles, personId, 'Bad Role')).rejects.toThrow(/audit/);

    expect(await roleRows(w.db, personId)).toEqual([]);
    expect(await findOpenInvite(w.db, tokenHash, NOW)).toBeDefined();
    expect(await auditAbout(w.db, personId)).toHaveLength(2);
  });

  it('keeps the link made with a role, including when inviting the same address again', async () => {
    const first = await inviteOne(w.db, inviter, { role: 'author' });
    expect(await findOpenInvite(w.db, first.tokenHash, NOW)).toBeDefined();
    const again = batchOf([first.email], { now: later(MINUTE_MS), role: 'manager' });

    await createInvites(w.db, admin, RULES, again);

    expect(await findOpenInvite(w.db, first.tokenHash, again.now)).toBeUndefined();
    const link = await findOpenInvite(w.db, again.invites[0].tokenHash, again.now);
    expect(link?.roles).toContainEqual({ role: 'manager', orgUnitId: null });
  });
});
