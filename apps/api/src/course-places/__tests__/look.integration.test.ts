import { readJobs, requestRetry, schema } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { trackJob } from '../../jobs/track.js';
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
  expect(counts).toEqual({ succeeded: 1, failed: 0 });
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
  expect(await lookAtPlaces(t.db, log)).toEqual({ succeeded: 1, failed: 0 });
  expect(await lookAtPlaces(t.db, log)).toEqual({ succeeded: 0, failed: 0 });
  expect(await Promise.all(staff.map(told))).toEqual([1, 1, 0, 0]);
  expect(await told(asker)).toBe(0);
});

const job = 'course-places';
const look = () => lookAtPlaces(t.db, log);

async function refusePlaces() {
  // Only new enrolments fail. Discovery, cleanup and job tracking still work.
  await t.db.execute(
    sql`alter table enrolments add constraint refuse_place check (false) not valid`,
  );
  try {
    await trackJob(t.db, job, log)(look);
    const [run] = await readJobs(t.db);
    return run;
  } finally {
    await t.db.execute(sql`alter table enrolments drop constraint refuse_place`);
  }
}

it('allows a retry when the only grant failed, even though both searches worked', async () => {
  const waits = await asks(new Date());
  const run = await refusePlaces();
  expect(run).toMatchObject({ outcome: 'failed', failures: 1 });
  expect(await told(waits)).toBe(0);
  expect(await requestRetry(t.db, job, run.runId)).toBe('requested');
  const retry = trackJob(t.db, job, log);
  expect(await retry(look, true)).toBe(true);
  expect(await retry(look, true)).toBe(false);
  expect(await t.db.select().from(enrolments).where(eq(enrolments.userId, waits))).toHaveLength(1);
  expect(await told(waits)).toBe(1);
});

it('counts actual cleanup alongside a failed grant as partial work', async () => {
  const existing = await seedCourse(t.db, org);
  const held = { organisationId: org, courseId: existing, userId: await person() };
  await t.db.insert(enrolments).values(held);
  await t.db.insert(courseRequests).values(held);
  const waits = await asks(new Date());
  const run = await refusePlaces();
  expect(run).toMatchObject({ outcome: 'partly', failures: 1 });
  expect(await requestRetry(t.db, job, run.runId)).toBe('refused');
  expect(
    await t.db.select().from(courseRequests).where(eq(courseRequests.userId, held.userId)),
  ).toHaveLength(0);
  expect(await look()).toEqual({ succeeded: 1, failed: 0 });
  expect(await told(waits)).toBe(1);
});

it('never fails the change that it follows', async () => {
  const broken = { transaction: () => Promise.reject(new Error('no connection')) };
  const key = { courseId: course, organisationId: org };
  await placeMayBeFree(broken as unknown as typeof t.db, log, key);
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: 'error', courseId: course }));
});
