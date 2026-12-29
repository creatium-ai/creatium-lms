import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  calendarLinkSince,
  calendarOwner,
  endCalendarLink,
  saveCalendarLink,
} from '../calendar-links.js';
import { changeScimPerson, deleteScimPerson } from '../people/scim.js';
import { deactivatePerson, reactivatePerson } from '../people/status.js';
import * as schema from '../schema.js';
import { giveRoleRow, policy, seedActor, seedSignedIn } from './people.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  sqlStateOf,
  SQLSTATE,
  type OpenTestDb,
} from './test-db.js';

const { auditEvents, calendarLinks, orgUnitMembers, organisations } = schema;
const hash = (key: string): string => createHash('sha256').update(key).digest('hex');
const rules = policy('people');

let t: OpenTestDb;
let org: string;
let me: { id: string; organisationId: string; requestId: string };
let person: { userId: string; organisationId: string };

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  me = { id: await seedSignedIn(t.db, org), organisationId: org, requestId: 'request-1' };
  person = { userId: me.id, organisationId: org };
});

const keyOf = (name: string): string => hash(`${name} ${me.id}`);
const save = async (name = 'first') =>
  saveCalendarLink(t.db, me, {
    keyHash: keyOf(name),
    replaces: await calendarLinkSince(t.db, person),
  });
const opens = (name = 'first') => calendarOwner(t.db, keyOf(name));
const actions = async () =>
  (await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, me.id))).filter(
    ({ action }) => action.startsWith('person.calendar_link'),
  );

describe('the link of a person', () => {
  it('is none until they make one, and then opens their calendar', async () => {
    expect(await calendarLinkSince(t.db, person)).toBeNull();
    const saved = await save();
    const createdAt = await calendarLinkSince(t.db, person);
    expect(createdAt).not.toBeNull();
    expect(saved).toEqual({ createdAt, renewed: false });
    expect(await opens()).toMatchObject(person);
    expect(await opens('another')).toBeUndefined();
  });

  it('is only one: a new one ends the one before', async () => {
    await save();
    expect(await save('second')).toMatchObject({ renewed: true });
    expect(await opens()).toBeUndefined();
    expect(await opens('second')).toMatchObject(person);
  });

  // Another window made or replaced it, or the answer to this person's first try was lost.
  it('is not replaced by someone who does not know of it', async () => {
    const link = (name: string, replaces: Date | null) =>
      saveCalendarLink(t.db, me, { keyHash: keyOf(name), replaces });
    await save();
    expect(await link('second', null)).toBe('changed');
    expect(await link('second', new Date(0))).toBe('changed');
    expect(await opens()).toMatchObject(person);
    await endCalendarLink(t.db, me);
    expect(await link('second', new Date(0))).toBe('changed');
    expect((await actions()).map(({ action }) => action).toSorted()).toEqual([
      'person.calendar_link_ended',
      'person.calendar_link_made',
    ]);
  });

  it('ends when they turn it off, once', async () => {
    await save();
    expect(await endCalendarLink(t.db, me)).toBe(true);
    expect(await opens()).toBeUndefined();
    expect(await endCalendarLink(t.db, me)).toBe(false);
  });

  it('is kept as a digest only, and the database refuses anything else', async () => {
    expect(
      await sqlStateOf(saveCalendarLink(t.db, me, { keyHash: 'the key itself', replaces: null })),
    ).toBe(SQLSTATE.check);
  });

  it('cannot be that of a person in another organisation', async () => {
    const elsewhere = { organisationId: await seedOrganisation(t.db), keyHash: keyOf('other') };
    const insert = t.db.insert(calendarLinks).values({ userId: me.id, ...elsewhere });
    expect(await sqlStateOf(insert)).toBe(SQLSTATE.foreignKey);
  });
});

it('records who made, renewed and turned it off, and nothing about the key', async () => {
  await save();
  await save('second');
  await endCalendarLink(t.db, me);
  await endCalendarLink(t.db, me);
  const records = await actions();
  const about = { actorId: me.id, targetType: 'person', requestId: 'request-1', details: {} };
  expect(records.map(({ action }) => action).toSorted()).toEqual([
    'person.calendar_link_ended',
    'person.calendar_link_made',
    'person.calendar_link_renewed',
  ]);
  for (const record of records) {
    expect(record).toMatchObject(about);
    expect(JSON.stringify(record)).not.toMatch(/[0-9a-f]{64}/);
  }
});

// A link follows the rule of a session: it stops with the person's access and with nothing less.
describe('a link and what happens to its person', () => {
  const directory = () => ({
    type: 'scim_token' as const,
    id: crypto.randomUUID(),
    organisationId: org,
    requestId: null,
  });

  it('ends for good when an admin deactivates them, also once they are back', async () => {
    const admin = await seedActor(t.db, org, 'admin');
    await save();
    await deactivatePerson(t.db, admin, rules, me.id);
    expect(await opens()).toBeUndefined();
    expect(await calendarLinkSince(t.db, person)).toBeNull();
    await reactivatePerson(t.db, admin, rules, me.id);
    expect(await opens()).toBeUndefined();
  });

  it('ends for good when the directory deactivates them, also once they are back', async () => {
    await save();
    const setActive = (active: boolean) =>
      changeScimPerson(t.db, directory(), rules, me.id, (now) => ({ ...now, active }));
    await setActive(false);
    expect(await opens()).toBeUndefined();
    await setActive(true);
    expect(await opens()).toBeUndefined();
  });

  it('ends when the directory removes them', async () => {
    await save();
    await deleteScimPerson(t.db, directory(), rules, me.id);
    expect(await opens()).toBeUndefined();
  });

  it('stays when the directory changes their name, or their team and role change', async () => {
    await save();
    await changeScimPerson(t.db, directory(), rules, me.id, (now) => ({
      ...now,
      displayName: 'Another name',
    }));
    const unit = await seedUnit(t.db, org);
    await t.db
      .insert(orgUnitMembers)
      .values({ organisationId: org, orgUnitId: unit, userId: me.id });
    await giveRoleRow(t.db, org, me.id, 'manager');
    await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, me.id));
    expect(await opens()).toMatchObject(person);
  });

  it('is not made for someone who was deactivated meanwhile', async () => {
    const admin = await seedActor(t.db, org, 'admin');
    await deactivatePerson(t.db, admin, rules, me.id);
    expect(await save()).toBe('deactivated');
    expect(await actions()).toEqual([]);
  });

  it('opens nothing while their company is closed, as nobody can sign in then', async () => {
    await save();
    const close = (closedAt: Date | null) =>
      t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, org));
    await close(new Date());
    expect(await opens()).toBeUndefined();
    await close(null);
    expect(await opens()).toMatchObject(person);
  });
});
