import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedActor, seedSignedIn, policy } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  sqlStateOf,
  SQLSTATE,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { deleteCourse } from '../../courses/delete.js';
import {
  courses,
  enrolments,
  notificationReceipts,
  notifications,
  organisations,
  orgUnitMembers,
  orgUnits,
  users,
} from '../../schema.js';
import {
  createNotification,
  listNotifications,
  myNotifications,
  sendDueNotifications,
} from '../index.js';

let db: OpenTestDb['db'];
let close: OpenTestDb['close'];
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());
const later = new Date(Date.now() + 86400000).toISOString();
const draft = { title: 'Update', message: 'Welcome' };
const everyone = { kind: 'everyone' } as const;
const courseAudience = (id: string) => ({ kind: 'course', id }) as const;
const teamAudience = (id: string) => ({ kind: 'team', id }) as const;
const rights = policy('roles');

async function setup() {
  const organisationId = await seedOrganisation(db);
  const admin = await seedActor(db, organisationId, 'it_admin');
  const id = await seedSignedIn(db, organisationId);
  const person = { id, organisationId };
  const inbox = () => myNotifications(db, person, { limit: 10 });
  const courseId = await seedCourse(db, organisationId);
  const teamId = await seedUnit(db, organisationId);
  return { admin, organisationId, person, inbox, courseId, teamId };
}
async function due(organisationId: string) {
  await db
    .update(notifications)
    .set({ sendAt: sql`now()` })
    .where(eq(notifications.organisationId, organisationId));
  return sendDueNotifications(db);
}

it('delivers to active accounts in this company and rechecks course access on each read', async () => {
  const { admin, organisationId, person, inbox, courseId } = await setup();
  const other = await setup();
  await seedPerson(db, organisationId);
  await seedPerson(db, organisationId, { status: 'deactivated', deactivatedAt: new Date() });
  const given = await createNotification(db, admin, rights, {
    ...draft,
    audience: everyone,
    courseId,
  });
  expect(given).toMatchObject({ recipients: 2, opened: 0, state: 'sent' });
  expect(await other.inbox()).toEqual([]);
  expect(await listNotifications(db, other.organisationId, { limit: 5 })).toEqual([]);
  expect((await inbox())[0]).not.toHaveProperty('courseId');
  await db.insert(enrolments).values({ organisationId, courseId, userId: person.id });
  expect((await inbox())[0].courseId).toBe(courseId);
  await db
    .update(enrolments)
    .set({ endsAt: sql`now()` })
    .where(eq(enrolments.courseId, courseId));
  expect((await inbox())[0]).not.toHaveProperty('courseId');
  await db.delete(users).where(eq(users.id, person.id));
  expect(await inbox()).toEqual([]);
});

it('uses direct team membership at send time and counts two sources once', async () => {
  const { admin, organisationId, person, inbox, teamId } = await setup();
  const member = { organisationId, orgUnitId: teamId, userId: admin.id };
  await db.insert(orgUnitMembers).values(member);
  const audience = teamAudience(teamId);
  await createNotification(db, admin, rights, { ...draft, audience, sendAt: later });
  expect(await sendDueNotifications(db)).toBe(0);
  await db.delete(orgUnitMembers).where(eq(orgUnitMembers.orgUnitId, teamId));
  for (const source of ['manual', 'sync']) {
    await db.insert(orgUnitMembers).values({ ...member, userId: person.id, source });
  }
  expect(await due(organisationId)).toBe(1);
  expect(await inbox()).toHaveLength(1);
  expect(await myNotifications(db, admin, { limit: 5 })).toEqual([]);
});

it('rejects a division as a team audience', async () => {
  const { admin, organisationId } = await setup();
  const audience = teamAudience(await seedUnit(db, organisationId, { kind: 'division' }));
  expect(await createNotification(db, admin, rights, { ...draft, audience })).toBe('not_found');
});

it('skips direct members when a scheduled team becomes a division', async () => {
  const { admin, organisationId, person, inbox, teamId } = await setup();
  const audience = teamAudience(teamId);
  await db.insert(orgUnitMembers).values({ organisationId, orgUnitId: teamId, userId: person.id });
  await createNotification(db, admin, rights, { ...draft, audience, sendAt: later });
  await db.update(orgUnits).set({ kind: 'division' }).where(eq(orgUnits.id, teamId));
  expect(await due(organisationId)).toBe(1);
  expect(await inbox()).toEqual([]);
});

it('excludes removed, expired and deactivated learners and includes a late enrollment', async () => {
  const { admin, organisationId, person, inbox, courseId } = await setup();
  const audience = courseAudience(courseId);
  const row = { organisationId, courseId };
  const gone = await seedSignedIn(db, organisationId);
  await db.insert(enrolments).values({ ...row, userId: admin.id });
  await createNotification(db, admin, rights, { ...draft, audience, sendAt: later });
  await db
    .update(enrolments)
    .set({ removedAt: new Date() })
    .where(eq(enrolments.courseId, courseId));
  await db.insert(enrolments).values([
    { ...row, userId: person.id },
    { ...row, userId: gone },
    { ...row, userId: await seedSignedIn(db, organisationId), endsAt: new Date(0) },
  ]);
  await db
    .update(users)
    .set({ status: 'deactivated', deactivatedAt: new Date() })
    .where(eq(users.id, gone));
  await due(organisationId);
  expect(await inbox()).toHaveLength(1);
  expect(await listNotifications(db, organisationId, { limit: 5 })).toMatchObject([
    { recipients: 1 },
  ]);
});

it('keeps history and never broadens a deleted audience', async () => {
  const { admin, organisationId, courseId, teamId, inbox } = await setup();
  const team = teamAudience(teamId);
  const course = courseAudience(courseId);
  for (const audience of [team, course, everyone]) {
    await createNotification(db, admin, rights, { ...draft, courseId, audience, sendAt: later });
  }
  await db.delete(orgUnits).where(eq(orgUnits.id, teamId));
  await db.delete(courses).where(eq(courses.id, courseId));
  expect(await due(organisationId)).toBe(3);
  expect(await inbox()).toHaveLength(1);
  expect((await inbox())[0].courseId).toBeUndefined();
  const rows = await listNotifications(db, organisationId, { limit: 5 });
  expect(rows.map((r) => r.recipients).sort()).toEqual([0, 0, 2]);
  expect(await sendDueNotifications(db)).toBe(0);
  await db.delete(organisations).where(eq(organisations.id, organisationId));
  expect(await listNotifications(db, organisationId, { limit: 5 })).toEqual([]);
  expect(await inbox()).toEqual([]);
});

it('clears both references when a course moves to deleted courses', async () => {
  const { admin, organisationId, courseId } = await setup();
  const audience = courseAudience(courseId);
  await createNotification(db, admin, rights, { ...draft, courseId, audience, sendAt: later });
  expect(await deleteCourse(db, unnamed(organisationId), courseId)).toBe('deleted');
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.organisationId, organisationId));
  expect(rows).toMatchObject([{ courseId: null, audienceCourseId: null }]);
  await due(organisationId);
});

it('rejects receipts with either foreign key from another company', async () => {
  const { admin, organisationId, person } = await setup();
  const other = await setup();
  const result = await createNotification(db, admin, rights, { ...draft, audience: everyone });
  if (typeof result === 'string' || !('id' in result)) {
    throw new Error('Expected a sent notification');
  }
  const receipt = { notificationId: result.id, userId: other.person.id };
  for (const company of [organisationId, other.organisationId]) {
    const insert = db.insert(notificationReceipts).values({ ...receipt, organisationId: company });
    expect(await sqlStateOf(insert)).toBe(SQLSTATE.foreignKey);
  }
  expect(
    await myNotifications(db, { ...person, organisationId: other.organisationId }, { limit: 5 }),
  ).toEqual([]);
});

it('finds words in the title or the message, and only what the person may see', async () => {
  const { admin, organisationId, person, inbox } = await setup();
  const other = await setup();
  const give = (title: string, message: string, as = admin) =>
    createNotification(db, as, rights, { title, message, audience: everyone });
  await give('Fire drill', 'Leave by the stairs.');
  await give('Kitchen', 'The FIRE door stays closed.');
  await give('100% done', 'Well done.');
  await give('Fire drill', 'Theirs.', other.admin);
  const titles = (rows: { title: string }[]) => rows.map(({ title }) => title);
  const ofAdmin = async (search: string) =>
    titles(await listNotifications(db, organisationId, { limit: 9, search }));
  const ofPerson = async (search: string) =>
    titles(await myNotifications(db, person, { limit: 9, search }));
  expect(await inbox()).toHaveLength(3);
  for (const find of [ofAdmin, ofPerson]) {
    expect((await find('fire')).sort()).toEqual(['Fire drill', 'Kitchen']);
    expect(await find('0%')).toEqual(['100% done']);
    expect(await find('theirs')).toEqual([]);
  }
});
