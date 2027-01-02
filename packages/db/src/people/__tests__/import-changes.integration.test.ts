import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  auditAbout,
  giveRoleRow,
  personRow,
  policy,
  roleRows,
  seedActor,
  seedSignedIn,
} from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolmentRules, enrolments, orgUnitMembers, personInvites, users } from '../../schema.js';
import { type ImportedChange } from '../import-changes.js';
import { peopleAt } from '../import-here.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { type PeopleActor } from '../types.js';

const RULES = { people: policy('people'), roles: policy('roles') };
const ADA = 'ada@example.test';

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let ada: string;

beforeAll(async () => {
  t = await openTestDb();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'admin');
  ada = await seedPerson(t.db, org, { email: ADA, displayName: 'Ada' });
});

afterAll(async () => {
  await t.close();
});

const changeOf = async (to: Omit<ImportedChange, 'before'>, email = ADA) => {
  const before = (await peopleAt(t.db, org, [email])).get(email);
  if (!before) {
    throw new Error('nobody has this email');
  }
  return { before, ...to };
};
const run = (changes: ImportedChange[], people: ImportedPerson[] = [], actor = admin) =>
  importPeople(t.db, actor, RULES, { people, changes, existing: 0 });
const placesOf = async (userId: string) =>
  (await t.db.select().from(orgUnitMembers).where(eq(orgUnitMembers.userId, userId))).map(
    (row) => row.orgUnitId,
  );
const place = (orgUnitId: string, source = 'manual') =>
  t.db.insert(orgUnitMembers).values({ organisationId: org, orgUnitId, userId: ada, source });
const everything = async () => [
  await t.db.select().from(users).orderBy(users.id),
  await auditAbout(t.db, ada),
  await auditAbout(t.db, org),
];
/** Courses that the team gives to whoever is in it. */
const coursesOf = async (orgUnitId: string) => {
  const given = [await seedCourse(t.db, org), await seedCourse(t.db, org)];
  for (const courseId of given) {
    await t.db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId, kind: 'unit', orgUnitId });
  }
  return given;
};
const invite = (userId: string) =>
  t.db.insert(personInvites).values({
    organisationId: org,
    userId,
    tokenHash: crypto.randomUUID().replaceAll('-', '').repeat(2),
    invitedBy: admin.id,
    lastSentAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
  });

describe('changing people who are here', () => {
  it('leaves someone who moves the course they finished in the old team, and no other', async () => {
    const [old, unitId] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    const [finished, begun] = await coursesOf(old);
    const [there] = await coursesOf(unitId);
    await place(old);
    await t.db
      .update(enrolments)
      .set({ completedAt: new Date() })
      .where(eq(enrolments.courseId, finished));

    expect(await run([await changeOf({ unitId })])).toMatchObject({ ok: true, changed: 1 });

    const rows = await t.db.select().from(enrolments).where(eq(enrolments.userId, ada));
    const held = rows.filter(({ removedAt }) => removedAt === null).map((row) => row.courseId);
    expect(held).toContain(finished);
    expect(held).toContain(there);
    expect(held).not.toContain(begun);
  });

  it('replaces the name, moves to the team and adds the role, with the records of a change by hand', async () => {
    const [old, unitId] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    await place(old);
    await giveRoleRow(t.db, org, ada, 'author');
    const { updatedAt } = await personRow(t.db, ada);

    const outcome = await run([
      await changeOf({ displayName: 'Ada Lovelace', role: 'manager', unitId }),
    ]);

    expect(outcome).toEqual({ ok: true, added: [], changed: 1 });
    const now = await personRow(t.db, ada);
    expect(now).toMatchObject({ displayName: 'Ada Lovelace', email: ADA, status: 'invited' });
    expect(now.updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
    expect((await roleRows(t.db, ada)).sort((a, b) => a.role.localeCompare(b.role))).toEqual([
      { role: 'author', source: 'manual' },
      { role: 'manager', source: 'manual' },
    ]);
    expect(await placesOf(ada)).toEqual([unitId]);
    const by = {
      actorType: 'person',
      actorId: admin.id,
      organisationId: org,
      requestId: admin.requestId,
    };
    const records = await auditAbout(t.db, ada);
    expect(records).toHaveLength(4);
    expect(records.map((row) => ({ ...row }))).toEqual(
      expect.arrayContaining([
        { ...by, action: 'person.updated', details: { changed: ['displayName'] } },
        { ...by, action: 'role.given', details: { role: 'manager' } },
        { ...by, action: 'unit.member_added', details: { unitId } },
        { ...by, action: 'unit.member_removed', details: { unitId: old } },
      ]),
    );
    expect(await auditAbout(t.db, org)).toMatchObject([
      { action: 'person.imported', details: { added: '0', updated: '1', existing: '0' } },
    ]);
  });

  it('enrols someone by the rules of the team they are added to', async () => {
    const [unitId, courseId] = [await seedUnit(t.db, org), await seedCourse(t.db, org)];
    await t.db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId, kind: 'unit', orgUnitId: unitId });
    await run([await changeOf({ unitId })]);
    const mine = await t.db.select().from(enrolments).where(eq(enrolments.userId, ada));
    expect(mine.map((row) => row.courseId)).toEqual([courseId]);
  });

  it('swaps the teams of two people', async () => {
    const [one, two] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    const bob = await seedPerson(t.db, org, { email: 'bob@example.test' });
    await place(one);
    await run([await changeOf({ unitId: two }, 'bob@example.test')]);

    const swap = [
      await changeOf({ unitId: two }),
      await changeOf({ unitId: one }, 'bob@example.test'),
    ];
    expect(await run(swap)).toMatchObject({ ok: true, changed: 2 });

    expect([await placesOf(ada), await placesOf(bob)]).toEqual([[two], [one]]);
  });

  it('takes the courses of the old team away on a move, but none that the new one gives too', async () => {
    const [from, to] = [await seedUnit(t.db, org), await seedUnit(t.db, org)];
    const [only, both] = [await seedCourse(t.db, org), await seedCourse(t.db, org)];
    const rule = (courseId: string, orgUnitId: string) => ({
      organisationId: org,
      courseId,
      kind: 'unit' as const,
      orgUnitId,
    });
    await t.db.insert(enrolmentRules).values([rule(only, from), rule(both, from), rule(both, to)]);
    await place(from);
    const enrolled = async () => t.db.select().from(enrolments).where(eq(enrolments.userId, ada));
    const kept = (await enrolled()).find(({ courseId }) => courseId === both);

    await run([await changeOf({ unitId: to })]);

    const rows = await enrolled();
    expect(rows.find(({ courseId }) => courseId === only)?.removedAt).not.toBeNull();
    expect(rows.find(({ courseId }) => courseId === both)).toEqual(kept);
  });

  it('gives a role to someone a directory keeps, and leaves its name and team', async () => {
    const unitId = await seedUnit(t.db, org);
    await t.db.update(users).set({ source: 'scim', sourceId: 'a' }).where(eq(users.id, ada));
    await place(unitId, 'scim');
    expect(await run([await changeOf({ role: 'manager' })])).toMatchObject({ ok: true });
    expect(await placesOf(ada)).toEqual([unitId]);
  });

  it('ends the open invite of someone who gets a role, and of nobody else', async () => {
    const other = await seedPerson(t.db, org, { email: 'other@example.test' });
    await invite(ada);
    await invite(other);

    await run([
      await changeOf({ role: 'manager' }),
      await changeOf({ displayName: 'Other' }, 'other@example.test'),
    ]);

    const invites = await t.db
      .select()
      .from(personInvites)
      .where(eq(personInvites.organisationId, org));
    expect(invites.find((row) => row.userId === ada)?.cancelledAt).not.toBeNull();
    expect(invites.find((row) => row.userId === other)?.cancelledAt).toBeNull();
    expect(await auditAbout(t.db, ada)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'person.updated', details: { changed: ['invite'] } }),
      ]),
    );
  });

  it('changes the caller too', async () => {
    const mine = (await personRow(t.db, admin.id)).email;
    expect(await run([await changeOf({ displayName: 'Myself' }, mine)])).toMatchObject({
      ok: true,
    });
    expect((await personRow(t.db, admin.id)).displayName).toBe('Myself');
  });
});

describe('what stops the whole file', () => {
  const since: [string, Omit<ImportedChange, 'before'>, () => Promise<unknown>][] = [
    [
      'the name was changed',
      { displayName: 'Ada L' },
      () => t.db.update(users).set({ displayName: 'By hand' }).where(eq(users.id, ada)),
    ],
    [
      'the email was changed',
      { displayName: 'Ada L' },
      () => t.db.update(users).set({ email: 'moved@example.test' }).where(eq(users.id, ada)),
    ],
    ['another role was given', { role: 'manager' }, () => giveRoleRow(t.db, org, ada, 'author')],
    [
      'they were deactivated',
      { displayName: 'Ada L' },
      () =>
        t.db
          .update(users)
          .set({ status: 'deactivated', deactivatedAt: new Date() })
          .where(eq(users.id, ada)),
    ],
    [
      'a directory took them over',
      { displayName: 'Ada L' },
      () => t.db.update(users).set({ scimUserName: 'ada' }).where(eq(users.id, ada)),
    ],
    ['they are gone', { displayName: 'Ada L' }, () => t.db.delete(users).where(eq(users.id, ada))],
  ];

  it.each(since)('%s since the file was read', async (_what, to, meanwhile) => {
    const change = await changeOf(to);
    await meanwhile();
    const before = await everything();
    const people = [{ email: 'new@example.test', displayName: null }];

    expect(await run([change], people)).toEqual({ ok: false, refused: 'changed_since' });
    expect(await everything()).toEqual(before);
  });

  it('they were placed in the team since the file was read', async () => {
    const unitId = await seedUnit(t.db, org);
    const change = await changeOf({ unitId });
    await place(unitId);
    expect(await run([change])).toEqual({ ok: false, refused: 'changed_since' });
  });

  it.each([
    ['is in two teams', 'manual'],
    ['has a team from a directory', 'scim'],
  ])('refuses to move someone who %s', async (_what, source) => {
    await place(await seedUnit(t.db, org), source);
    await place(await seedUnit(t.db, org));
    const change = await changeOf({ unitId: await seedUnit(t.db, org) });
    expect(await run([change])).toEqual({ ok: false, refused: 'changed_since' });
    expect(await placesOf(ada)).toHaveLength(2);
  });

  it('someone of another organisation is in it', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await seedPerson(t.db, other, { email: 'x@example.test', displayName: 'X' });
    const before = (await peopleAt(t.db, other, ['x@example.test'])).get('x@example.test');
    expect(before).toBeDefined();
    const outcome = await run([{ before: before!, displayName: 'Taken over' }]);
    expect(outcome).toEqual({ ok: false, refused: 'changed_since' });
    expect((await personRow(t.db, theirs)).displayName).toBe('X');
  });

  it('a team is gone by the time it is written', async () => {
    const change = await changeOf({ displayName: 'Ada L', unitId: crypto.randomUUID() });
    expect(await run([change])).toEqual({ ok: false, refused: 'gone' });
    expect((await personRow(t.db, ada)).displayName).toBe('Ada');
  });

  it.each([
    ['someone who no longer manages people', 'manager', { displayName: 'A' }, 'not_allowed'],
    ['making someone here an IT admin', 'it_admin', { role: 'it_admin' }, 'role_above_actor'],
  ])('refuses %s', async (_what, holds, to, refused) => {
    const actor = await seedActor(t.db, org, holds);
    expect(await run([await changeOf(to)], [], actor)).toEqual({ ok: false, refused });
  });

  it('refuses to change a person who may do more than the caller', async () => {
    const above = await seedSignedIn(t.db, org, { email: 'above@example.test' });
    await giveRoleRow(t.db, org, above, 'it_admin');
    const change = await changeOf({ displayName: 'Lower' }, 'above@example.test');
    expect(await run([change])).toEqual({ ok: false, refused: 'above_actor' });
  });
});

describe('peopleAt', () => {
  it('reads the roles and places of each, but not a role over one unit', async () => {
    const orgUnitId = await seedUnit(t.db, org);
    await t.db.insert(orgUnitMembers).values([
      { organisationId: org, orgUnitId, userId: ada },
      { organisationId: org, orgUnitId, userId: ada, source: 'a-sync' },
    ]);
    await giveRoleRow(t.db, org, ada, 'manager', { source: 'idp-group:x' });
    await giveRoleRow(t.db, org, ada, 'author', { orgUnitId });
    expect((await peopleAt(t.db, org, [ADA])).get(ADA)).toEqual({
      id: ada,
      email: ADA,
      displayName: 'Ada',
      status: 'invited',
      fromDirectory: false,
      roles: ['manager'],
      unitIds: [orgUnitId],
      syncedUnitIds: [orgUnitId],
      work: null,
    });
  });

  it("finds a sync's user name, but whose email it is comes first", async () => {
    const synced = await seedPerson(t.db, org, {
      email: 'b@example.test',
      scimUserName: 'Login@X.test',
    });
    const [email, login] = ['b@example.test', 'login@x.test'];
    const found = await peopleAt(t.db, org, [email, login]);
    expect(found.get(login)).toMatchObject({ id: synced, fromDirectory: true });
    const owner = await seedPerson(t.db, org, { email: login, scimUserName: 'elsewhere' });
    expect((await peopleAt(t.db, org, [login])).get(login)?.id).toBe(owner);
  });
});
