import { and, eq, sql } from 'drizzle-orm';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { enrolByHand, removeByHand } from '../../courses/enrol-by-hand.js';
import { takeEmail, type TakenEmail } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { COURSE_ASSIGNED } from '../settings.js';

const { courseEmailSettings, mailQueue } = schema;

export const turnOn = (db: TestDb, organisationId: string) =>
  db.insert(courseEmailSettings).values({ organisationId });

/** A company with the emails on, and somebody who uses it. */
export async function companyWithEmails(db: TestDb) {
  const org = await seedOrganisation(db);
  await turnOn(db, org);
  return { org, someone: await seedPerson(db, org, { status: 'active' }) };
}

/** Somebody gets a course, as an admin does it. */
export async function give(
  db: TestDb,
  org: string,
  userId: string,
  courseId?: string,
): Promise<string> {
  const course = courseId ?? (await seedCourse(db, org));
  await enrolByHand(db, unnamed(org), { courseId: course, userId });
  return course;
}

export const takeAway = (db: TestDb, org: string, userId: string, courseId: string) =>
  removeByHand(db, unnamed(org), { courseId, userId });

/** What waits for one person, the courses only. */
export async function waitingFor(db: TestDb, userId: string): Promise<(string | null)[]> {
  const rows = await db
    .select({ courseId: mailQueue.courseId })
    .from(mailQueue)
    .where(and(eq(mailQueue.userId, userId), eq(mailQueue.state, 'waiting')))
    .orderBy(mailQueue.createdAt);
  return rows.map(({ courseId }) => courseId);
}

/** The ten minutes in which courses are put together go by, for one company. */
export const tenMinutesLater = (db: TestDb, organisationId: string) =>
  db
    .update(mailQueue)
    .set({ sendAt: sql`${mailQueue.sendAt} - interval '10 minutes'` })
    .where(eq(mailQueue.organisationId, organisationId));

/** The next email, whoever it is for. */
export const next = (db: TestDb): Promise<TakenEmail | undefined> =>
  takeEmail(db, { kinds: [COURSE_ASSIGNED] });
