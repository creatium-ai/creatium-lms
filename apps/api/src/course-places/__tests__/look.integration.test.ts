import { randomUUID } from 'node:crypto';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { placeMayBeFree } from '../fill.js';
import { lookAtPlaces } from '../look.js';

const { courseCatalogSettings, courseRequests, enrolments, notificationReceipts, roleAssignments } =
  schema;
const log = vi.fn();
let t: OpenTestDb;
let org: string;
let course: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  log.mockClear();
  org = await seedOrganisation(t.db);
  course = await seedCourse(t.db, org, { title: 'Safe lifting' });
  await t.db
    .insert(courseCatalogSettings)
    .values({ courseId: course, organisationId: org, enabled: true, places: 1 });
});

const person = () => seedPerson(t.db, org, { status: 'active' });
const asks = async (waitingSince: Date | null = null) => {
  const userId = await person();
  await t.db
    .insert(courseRequests)
    .values({ courseId: course, organisationId: org, userId, waitingSince });
  return userId;
};
const told = async (userId: string) =>
  (await t.db.select().from(notificationReceipts).where(eq(notificationReceipts.userId, userId)))
    .length;

it('gives the place of somebody whose access ended by itself to who waits', async () => {
  const before = await person();
  await t.db.insert(enrolments).values({
    organisationId: org,
    courseId: course,
    userId: before,
    endsAt: new Date(Date.now() - 1_000),
  });
  const waits = await asks(new Date());
  const counts = await lookAtPlaces(t.db, log);
  expect(counts.failed).toBe(0);
  const rows = await t.db.select().from(enrolments).where(eq(enrolments.userId, waits));
  expect(rows).toHaveLength(1);
  expect(await told(waits)).toBe(1);
});

it('tells those who can enroll people of requests, and nobody else', async () => {
  const roles = ['admin', 'it_admin', 'author', 'manager'];
  const staff = await Promise.all(roles.map(() => person()));
  await t.db
    .insert(roleAssignments)
    .values(staff.map((userId, i) => ({ organisationId: org, userId, role: roles[i] })));
  const asker = await asks();
  await lookAtPlaces(t.db, log);
  await lookAtPlaces(t.db, log);
  expect(await Promise.all(staff.map(told))).toEqual([1, 1, 0, 0]);
  expect(await told(asker)).toBe(0);
});

it('says when learners could not be counted again, without stopping the rest', async () => {
  const lost = { courseId: randomUUID(), organisationId: org, enrolmentIds: ['no id'] };
  const fine = { courseId: course, organisationId: org, enrolmentIds: [] };
  const counts = await lookAtPlaces(t.db, log, () => Promise.resolve([lost, fine]));
  expect(counts.failed).toBe(1);
  const msg = 'learners not counted again, a later look tries again';
  expect(log).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'error', msg, courseId: lost.courseId }),
  );
});

it('never fails the change that it follows', async () => {
  const broken = { transaction: () => Promise.reject(new Error('no connection')) };
  const key = { courseId: course, organisationId: org };
  await placeMayBeFree(broken as unknown as typeof t.db, log, key);
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error', courseId: course }));
});

it('tells the direct manager and not the admins, where the company chose that', async () => {
  const [admin, boss] = [await person(), await person()];
  await t.db.insert(roleAssignments).values({ organisationId: org, userId: admin, role: 'admin' });
  await t.db
    .update(schema.organisations)
    .set({ requestsToManager: true })
    .where(eq(schema.organisations.id, org));
  const asker = await asks();
  await t.db
    .insert(schema.workDetails)
    .values({ organisationId: org, userId: asker, directManagerId: boss });
  await lookAtPlaces(t.db, log);
  await lookAtPlaces(t.db, log);
  expect([await told(boss), await told(admin)]).toEqual([1, 0]);
});
