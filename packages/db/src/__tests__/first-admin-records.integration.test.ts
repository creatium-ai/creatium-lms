import { and, eq, notInArray } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bootstrapFirstAdmin } from '../first-admin.js';
import { linkPersonToSubject } from '../first-sign-in.js';
import * as schema from '../schema.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

const { auditEvents, organisations, roleAssignments, users } = schema;
const OWNER = 'owner@example.test';
const TYPO = 'typo@example.test';
const IT_ADMIN = { role: 'it_admin' };

let t: OpenTestDb;
let read: string[];
beforeEach(async () => {
  read = [];
  t = await openTestDb();
});
afterEach(() => t.close());

const start = (email: string) =>
  bootstrapFirstAdmin(t.db, {
    email,
    organisationName: 'Acme',
    role: 'it_admin',
    adminRoles: ['it_admin', 'admin'],
  });
const idOf = async (email: string) =>
  (await t.db.select().from(users).where(eq(users.email, email)))[0].id;

/** What was recorded in an organisation, by action. Nobody did any of it, and no request asked. */
async function recordedIn(organisationId: string) {
  const rows = await t.db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.organisationId, organisationId), notInArray(auditEvents.id, read)));
  for (const row of rows) {
    expect(row).toMatchObject({ actorType: 'person', actorId: null, requestId: null });
  }
  return rows
    .map(({ action, targetId, details }) => [action, targetId, details])
    .sort(([a], [b]) => String(a).localeCompare(String(b)));
}
/** The log cannot be emptied, so what it holds by now is passed over from here on. */
async function startReading() {
  const rows = await t.db.select({ id: auditEvents.id }).from(auditEvents);
  read = rows.map(({ id }) => id);
}

describe('what the log says of the first admin an install names', () => {
  it('has the organization, the person and their role when all three are new', async () => {
    await start(OWNER);

    const [{ id }] = await t.db.select().from(organisations);
    const owner = await idOf(OWNER);
    expect(await recordedIn(id)).toEqual([
      ['organisation.created', id, {}],
      ['person.created', owner, {}],
      ['role.given', owner, IT_ADMIN],
    ]);
  });

  it('has nothing more after another start with the same address', async () => {
    await start(OWNER);
    const before = await t.db.select().from(auditEvents);

    expect(await start(OWNER)).toBe('granted');
    expect(await start(OWNER)).toBe('granted');

    expect(await t.db.select().from(auditEvents)).toEqual(before);
  });

  it('has one record of each change when several servers start at once', async () => {
    await Promise.all([start(OWNER), start(OWNER), start(OWNER)]);
    expect(await t.db.select().from(auditEvents)).toHaveLength(3);
  });

  it('has only the role for somebody who is there already', async () => {
    const org = await seedOrganisation(t.db);
    const learner = await seedPerson(t.db, org, {
      email: OWNER,
      externalId: 'subject',
      status: 'active',
    });

    await start(OWNER);

    expect(await recordedIn(org)).toEqual([['role.given', learner, IT_ADMIN]]);
  });

  it('has the role also for somebody who holds it by hand, as it stays when that one is taken', async () => {
    const org = await seedOrganisation(t.db);
    const userId = await seedPerson(t.db, org, { email: OWNER });
    await t.db.insert(roleAssignments).values({ organisationId: org, userId, role: 'it_admin' });

    await start(OWNER);
    await start(OWNER);

    expect(await recordedIn(org)).toEqual([['role.given', userId, IT_ADMIN]]);
  });

  it('has nothing where the address is not used', async () => {
    const org = await seedOrganisation(t.db);
    await seedPerson(t.db, org, {
      email: OWNER,
      status: 'deactivated',
      deactivatedAt: new Date(),
    });

    expect(await start(OWNER)).toBe('deactivated');
    expect(await recordedIn(org)).toEqual([]);
  });
});

describe('what the log says when the address is changed', () => {
  it('has the role that the one before lost, who stays', async () => {
    await start(OWNER);
    const [{ id: org }] = await t.db.select().from(organisations);
    const owner = await idOf(OWNER);
    await linkPersonToSubject(t.db, { subject: 'subject', email: OWNER });
    await t.db.update(users).set({ status: 'deactivated', deactivatedAt: new Date() });
    await startReading();

    await start('next@example.test');

    const next = await idOf('next@example.test');
    expect(await recordedIn(org)).toEqual([
      ['person.created', next, {}],
      ['role.given', next, IT_ADMIN],
      ['role.removed', owner, IT_ADMIN],
    ]);
  });

  it('has the person whom a mistyped address made, in the company they were in', async () => {
    const first = await seedOrganisation(t.db);
    await start(TYPO);
    const typo = await idOf(TYPO);
    const second = await seedOrganisation(t.db);
    const owner = await seedPerson(t.db, second, { email: OWNER });
    await startReading();

    await start(OWNER);

    expect(await recordedIn(first)).toEqual([
      ['person.removed', typo, {}],
      ['role.removed', typo, IT_ADMIN],
    ]);
    expect(await recordedIn(second)).toEqual([['role.given', owner, IT_ADMIN]]);
  });

  it('has nothing in a closed company, where nothing is taken back', async () => {
    const closed = await seedOrganisation(t.db);
    await start(TYPO);
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, closed));
    await seedOrganisation(t.db);
    await startReading();

    await start(OWNER);

    expect(await recordedIn(closed)).toEqual([]);
    const kept = and(eq(roleAssignments.organisationId, closed), eq(users.email, TYPO));
    const roles = t.db
      .select()
      .from(roleAssignments)
      .innerJoin(users, eq(users.id, roleAssignments.userId));
    expect(await roles.where(kept)).toHaveLength(1);
  });
});
