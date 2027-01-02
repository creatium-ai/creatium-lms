import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor, seedSignedIn } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import {
  attempts,
  auditEvents,
  courses,
  enrolments,
  notificationGroupMembers,
  notificationGroups,
  notificationReceipts,
  notifications,
  orgUnitMembers,
  users,
} from '../../schema.js';
import { launchItem } from '../../courses/items/launch.js';
import {
  changeNotificationGroup,
  createNotification,
  listNotificationPeople,
  notificationReach,
  notificationResult,
  openNotification,
  sendDueNotifications,
  type NotificationAudience,
} from '../index.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());
const rights = policy('roles');
const crew = 'Crew';
const north = 'North';
function requireRow<T extends { id: string }>(result: T | string | { unavailable: number[] }) {
  if (typeof result === 'string') {
    throw new Error(result);
  }
  if ('unavailable' in result) {
    throw new Error('Unavailable people');
  }
  return result;
}
const draft = { title: 'Update', message: 'Welcome' };

async function setup() {
  const organisationId = await seedOrganisation(db);
  const actor = await seedActor(db, organisationId, 'it_admin');
  const ids = [
    actor.id,
    await seedSignedIn(db, organisationId),
    await seedSignedIn(db, organisationId),
  ];
  const send = (chosen: string[], courseId?: string) =>
    createNotification(db, actor, rights, {
      ...draft,
      courseId,
      audience: { kind: 'people', ids: chosen },
    });
  const group = (input: Parameters<typeof changeNotificationGroup>[3]) =>
    changeNotificationGroup(db, actor, rights, input);
  return { organisationId, actor, ids, group, send };
}

it('delivers to 500 active people but refuses 501 or a foreign person', async () => {
  const { organisationId, send, ids, group } = await setup();
  const foreign = await seedSignedIn(db, await seedOrganisation(db));
  expect(await send([...ids, foreign])).toEqual({ unavailable: [ids.length] });
  expect(await group({ name: crew, ids: [foreign] })).toEqual({ unavailable: [0] });
  const rows = Array.from({ length: 500 }, (_, i) => ({
    organisationId,
    email: `learner${i}@example.test`,
    status: 'active' as const,
  }));
  const chosen = (await db.insert(users).values(rows).returning({ id: users.id })).map((r) => r.id);
  expect(await send(chosen)).toMatchObject({ recipients: 500 });
  expect(typeof (await send([...chosen, ids[0]]))).toBe('string');
});

it('keeps a deleted group snapshot and skips a person who left', async () => {
  const { actor, organisationId, ids, group } = await setup();
  // Active in the same company, but not in the group.
  await seedSignedIn(db, organisationId);
  const saved = requireRow(await group({ name: crew, ids }));
  expect(await group({ name: 'CREW', ids })).toBe('duplicate');
  const audience = { kind: 'group', id: saved.id } as const;
  const sendAt = new Date(Date.now() + 86400000).toISOString();
  const row = requireRow(
    await createNotification(db, actor, rights, { ...draft, audience, sendAt }),
  );
  await group({ id: saved.id, name: north });
  await group({ id: saved.id });
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, ids[1]));
  await db
    .update(notifications)
    .set({ sendAt: sql`now()` })
    .where(eq(notifications.id, row.id));
  await sendDueNotifications(db);
  expect(await notificationResult(db, organisationId, row.id)).toMatchObject({ recipients: 2 });
  const got = await db
    .select({ id: notificationReceipts.userId })
    .from(notificationReceipts)
    .where(eq(notificationReceipts.notificationId, row.id));
  expect(got.map((r) => r.id).sort()).toEqual([ids[0], ids[2]].sort());
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.targetId, saved.id))
    .orderBy(auditEvents.createdAt);
  expect(events.map((e) => e.details)).toEqual([{}, {}, { name: north }]);
});

it('sends to a group only under the name the sender confirmed', async () => {
  const { actor, organisationId, ids, group } = await setup();
  const { id } = requireRow(await group({ name: crew, ids }));
  await group({ id, name: north });
  const send = (name?: string) =>
    createNotification(db, actor, rights, { ...draft, audience: { kind: 'group', id, name } });
  expect(await send(crew)).toBe('renamed_group');
  expect(await db.$count(notifications, eq(notifications.organisationId, organisationId))).toBe(0);
  expect(await send(north)).toMatchObject({ audience: { name: north }, recipients: 3 });
  expect(await send()).toMatchObject({ audience: { name: north } });
});

it('skips the update and audit entry for an unchanged group name', async () => {
  const { ids, group } = await setup();
  const saved = requireRow(await group({ name: crew, ids }));
  const version = async () => {
    const query = sql`select xmin from notification_groups where id = ${saved.id}`;
    return (await db.execute(query)).rows;
  };
  const before = await version();
  expect(await group(saved)).toEqual(saved);
  expect(await version()).toEqual(before);
  expect(await db.$count(auditEvents, eq(auditEvents.targetId, saved.id))).toBe(1);
});

it('stops at 50 saved groups', async () => {
  const { organisationId, ids, group } = await setup();
  await db
    .insert(notificationGroups)
    .values(Array.from({ length: 49 }, (_, i) => ({ organisationId, name: 'Team ' + i })));
  expect(await group({ name: 'Last', ids })).toMatchObject({ name: 'Last' });
  expect(await group({ name: 'Extra', ids })).toBe('full');
});

it('keeps opening rates with the right division for teams with the same name', async () => {
  const { organisationId, actor, ids, send } = await setup();
  const name = 'Sales';
  const south = 'South';
  const other = await seedSignedIn(db, organisationId);
  async function addTeam(division: string, members: string[]) {
    const parentId = await seedUnit(db, organisationId, { name: division, kind: 'division' });
    const orgUnitId = await seedUnit(db, organisationId, { parentId, name });
    await db
      .insert(orgUnitMembers)
      .values(members.map((userId) => ({ organisationId, orgUnitId, userId })));
  }
  await addTeam(north, ids);
  await addTeam(south, [other, ...ids.slice(1)]);
  const row = requireRow(await send([...ids, other]));
  await openNotification(db, actor, row.id);
  const result = await notificationResult(db, organisationId, row.id);
  expect(result?.teams).toEqual(
    expect.arrayContaining([
      { name, path: north, percent: 33 },
      { name, path: south, percent: 0 },
    ]),
  );
});

it('tells teams with the same name and place apart', async () => {
  const { organisationId, ids, send } = await setup();
  const name = 'Sales';
  const units: string[] = [];
  for (const sourceId of ['one', 'two']) {
    const orgUnitId = await seedUnit(db, organisationId, { name, source: 'scim', sourceId });
    units.push(orgUnitId);
    await db
      .insert(orgUnitMembers)
      .values(ids.map((userId) => ({ organisationId, orgUnitId, userId })));
  }
  const row = requireRow(await send(ids));
  const result = await notificationResult(db, organisationId, row.id);
  expect(result?.teams.map((team) => team.name).sort()).toEqual(
    units.map((unit) => `Sales (${unit.slice(0, 8)})`).sort(),
  );
});

it('gives a team its short ID when its namesake is too small for the report', async () => {
  const { organisationId, ids, send } = await setup();
  const name = 'Sales';
  const parentId = await seedUnit(db, organisationId, { name: north, kind: 'division' });
  const add = (sourceId: string, parent?: string) =>
    seedUnit(db, organisationId, { name, source: 'scim', sourceId, parentId: parent });
  const large = await add('large');
  const small = await add('small');
  // Another place already tells this one apart.
  const inNorth = await add('north', parentId);
  await db
    .insert(orgUnitMembers)
    .values([
      ...ids.map((userId) => ({ organisationId, orgUnitId: large, userId })),
      ...ids.map((userId) => ({ organisationId, orgUnitId: inNorth, userId })),
      { organisationId, orgUnitId: small, userId: ids[0] },
    ]);
  const row = requireRow(await send(ids));
  const result = await notificationResult(db, organisationId, row.id);
  expect(result?.teams).toEqual(
    expect.arrayContaining([
      { name: `Sales (${large.slice(0, 8)})`, path: '', percent: 0 },
      { name, path: north, percent: 0 },
    ]),
  );
  expect(result?.teams).toHaveLength(2);
});

it('counts as waiting only people who can still get a reminder', async () => {
  const { organisationId, actor, ids, send } = await setup();
  const row = requireRow(await send(ids));
  await openNotification(db, actor, row.id);
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, ids[1]));
  expect(await notificationResult(db, organisationId, row.id)).toMatchObject({
    recipients: 3,
    opened: 1,
    waiting: 1,
  });
});

async function enrolledTeam() {
  const { organisationId: org, actor, ids, send } = await setup();
  const courseId = await seedCourse(db, org);
  const teamId = await seedUnit(db, org, { name: 'West' });
  const small = await seedUnit(db, org);
  const add = (orgUnitId: string, userId: string) => ({ organisationId: org, orgUnitId, userId });
  await db
    .insert(orgUnitMembers)
    .values([
      ...ids.map((id) => add(teamId, id)),
      add(small, ids[0]),
      add(small, ids[1]),
      { ...add(small, ids[0]), source: 'sync' },
    ]);
  const join = async (userId: string, completedAt?: Date) => {
    const [row] = await db
      .insert(enrolments)
      .values({ organisationId: org, userId, courseId, completedAt })
      .returning();
    return { organisationId: org, enrolmentId: row.id };
  };
  const previous = await join(ids[0], new Date());
  const later = await join(ids[1]);
  await join(ids[2]);
  await db.insert(attempts).values(previous);
  return { org, actor, ids, send, courseId, teamId, previous, later };
}
it('filters by progress and counts first starts after delivery without naming people or small teams', async () => {
  const { org, actor, ids, send, courseId, teamId, previous, later } = await enrolledTeam();
  const result = requireRow(await send(ids, courseId));
  await db.insert(attempts).values([later, { ...previous, number: 2 }]);
  await openNotification(db, actor, result.id);
  const stages = ['finished', 'started', 'not_started'] as const;
  for (const [i, progress] of stages.entries()) {
    const rows = await listNotificationPeople(db, org, { teamId, courseId, progress, limit: 10 });
    expect(rows?.map((r) => r.id)).toEqual([ids[i]]);
  }
  expect(await notificationResult(db, org, result.id)).toEqual({
    title: draft.title,
    waiting: 2,
    recipients: 3,
    opened: 1,
    started: 1,
    teams: [{ name: 'West', path: '', percent: 33 }],
    reminder: 'early',
  });
  // In a course of modules, such a row alone is that of a lesson marked by hand, and no start.
  const inModules = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
  await db.update(courses).set(inModules).where(eq(courses.id, courseId));
  // Someone else who did open a lesson says nothing about them.
  const other = await seedInModules(db, org, [{}]);
  await launchItem(db, { ...other, itemId: other.items[0] });
  expect(await notificationResult(db, org, result.id)).toMatchObject({ started: 0 });
});

it('counts who a message reaches and who is not on its course, for every audience', async () => {
  const { org, ids, courseId, teamId } = await enrolledTeam();
  const outsider = await seedSignedIn(db, org);
  await db
    .insert(orgUnitMembers)
    .values({ organisationId: org, orgUnitId: teamId, userId: outsider });
  const everybody = [...ids, outsider];
  const [saved] = await db
    .insert(notificationGroups)
    .values({ organisationId: org, name: crew })
    .returning();
  await db
    .insert(notificationGroupMembers)
    .values(
      [ids[1], outsider].map((userId) => ({ organisationId: org, groupId: saved.id, userId })),
    );
  const other = await seedCourse(db, org, { published: false });
  const reach = (audience: NotificationAudience, linked = courseId) =>
    notificationReach(db, org, { audience, courseId: linked });
  const answer = (recipients: number, notOnCourse: number, published = true) => ({
    published,
    recipients,
    notOnCourse,
  });
  expect(await reach({ kind: 'everyone' })).toEqual(answer(4, 1));
  expect(await reach({ kind: 'people', ids: [ids[0], outsider] })).toEqual(answer(2, 1));
  expect(await reach({ kind: 'group', id: saved.id })).toEqual(answer(2, 1));
  expect(await reach({ kind: 'team', id: teamId })).toEqual(answer(4, 1));
  expect(await reach({ kind: 'course', id: courseId })).toEqual(answer(3, 0));
  expect(await reach({ kind: 'course', id: courseId }, other)).toEqual(answer(3, 3, false));

  const past = new Date(Date.now() - 1000);
  const seat = (userId: string) =>
    and(eq(enrolments.courseId, courseId), eq(enrolments.userId, userId));
  await db.update(enrolments).set({ removedAt: past }).where(seat(ids[1]));
  await db.update(enrolments).set({ endsAt: past }).where(seat(ids[2]));
  const gone = { status: 'deactivated' as const, deactivatedAt: past };
  await db.update(users).set(gone).where(eq(users.id, outsider));
  expect(await reach({ kind: 'people', ids: everybody })).toEqual(answer(3, 2));
});

it('says nothing about a course or people of another company', async () => {
  const { org, ids, courseId } = await enrolledTeam();
  const elsewhere = await enrolledTeam();
  const audience = { kind: 'people' as const, ids };
  expect(await notificationReach(db, elsewhere.org, { audience, courseId })).toBeUndefined();
  for (const theirs of [
    { kind: 'team' as const, id: elsewhere.teamId },
    { kind: 'course' as const, id: elsewhere.courseId },
    { kind: 'group' as const, id: crypto.randomUUID() },
  ]) {
    expect(await notificationReach(db, org, { audience: theirs, courseId })).toBeUndefined();
  }
  const people = { kind: 'people' as const, ids: elsewhere.ids };
  expect(await notificationReach(db, org, { audience: people, courseId })).toEqual({
    published: true,
    recipients: 0,
    notOnCourse: 0,
  });
});
