import { eq, sql } from 'drizzle-orm';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedActor } from '../../__tests__/people.js';
import { seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { joinListedCourse } from '../catalog-settings.js';
import { type CatalogLearner } from '../catalog.js';
import { type JoinRules } from '../join-rules.js';

const { courseCatalogSettings, courseRequests, enrolments, notificationReceipts, notifications } =
  schema;

/** A company with one offered course, an admin, and what the tests ask of them. */
export async function offeredCourse(db: TestDb, org: string, rules: Partial<JoinRules> = {}) {
  const courseId = await seedCourse(db, org, { title: 'Customer conversations' });
  await db
    .insert(courseCatalogSettings)
    .values({ courseId, organisationId: org, enabled: true, ...rules });
  const admin: PeopleActor = await seedActor(db, org, 'admin');
  return { courseId, organisationId: org, admin };
}
export type OfferedCourse = Awaited<ReturnType<typeof offeredCourse>>;

export async function learner(db: TestDb, organisationId: string): Promise<CatalogLearner> {
  const id = await seedPerson(db, organisationId, { status: 'active' });
  return { organisationId, id, requestId: `asked-by-${id}` };
}

/** New people who ask for the course one after the other, in this order. */
export async function asking(db: TestDb, course: OfferedCourse, count: number) {
  const people: CatalogLearner[] = [];
  for (let i = 0; i < count; i += 1) {
    const person = await learner(db, course.organisationId);
    await joinListedCourse(db, person, course.courseId);
    people.push(person);
  }
  return people;
}

export const requestsOf = (db: TestDb, { courseId }: OfferedCourse) =>
  db
    .select()
    .from(courseRequests)
    .where(eq(courseRequests.courseId, courseId))
    .orderBy(courseRequests.waitingSince, courseRequests.createdAt);

export const requestIds = async (db: TestDb, course: OfferedCourse) =>
  (await requestsOf(db, course)).map(({ id }) => id);

/** Who has the course now. */
export async function holders(db: TestDb, { courseId }: OfferedCourse): Promise<string[]> {
  const rows = await db
    .select({ id: enrolments.userId })
    .from(enrolments)
    .where(sql`${enrolments.courseId}=${courseId} and ${enrolments.removedAt} is null`);
  return rows.map(({ id }) => id).sort();
}

export const idsOf = (people: readonly CatalogLearner[]) => people.map(({ id }) => id).sort();

/** The titles in somebody's inbox, oldest first, and the texts under them. */
export const inboxOf = (db: TestDb, userId: string) =>
  db
    .select({ title: notifications.title, message: notifications.message })
    .from(notificationReceipts)
    .innerJoin(notifications, eq(notifications.id, notificationReceipts.notificationId))
    .where(eq(notificationReceipts.userId, userId))
    .orderBy(notifications.sentAt);
