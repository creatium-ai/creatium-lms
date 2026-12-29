import { and, eq, sql } from 'drizzle-orm';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { takeEmail, type TakenEmail } from '../../mail-queue/index.js';
import { dueReminderSettings, enrolments, learningPathLearners, mailQueue } from '../../schema.js';
import { queueReminders } from '../look.js';
import { COURSE_DUE } from '../settings.js';

const DAY = 86_400_000;

/** The end of a day in UTC, counted from today, as the admin app gives a due date. */
export const endOfDay = (inDays: number): Date => {
  const day = new Date(Date.now() + inDays * DAY);
  day.setUTCHours(23, 59, 59, 0);
  return day;
};

/** The reminders are on, and were `days` ago when it was last looked. */
export const remindersOn = (db: TestDb, organisationId: string, days = 0) =>
  db.insert(dueReminderSettings).values({
    ...{ organisationId, enabled: true, daysBefore: [7, 1], daysAfter: [1, 7] },
    lookedAt: sql`now() - interval '61 minutes' - make_interval(days => ${days})`,
  });

/** An hour goes by, or some days, in which no server ran. */
export const goBy = (db: TestDb, organisationId: string, { days = 0 } = {}) =>
  db
    .update(dueReminderSettings)
    .set({ lookedAt: sql`now() - interval '61 minutes' - make_interval(days => ${days})` })
    .where(eq(dueReminderSettings.organisationId, organisationId));

/** A company with the reminders on, and somebody who uses it. */
export async function companyWithReminders(db: TestDb) {
  const org = await seedOrganisation(db);
  await remindersOn(db, org);
  return { org, someone: await seedPerson(db, org, { status: 'active' }) };
}

/** Somebody has a course that is due in so many days. It may be over already. */
export async function giveDue(
  db: TestDb,
  { org, userId, title }: { org: string; userId: string; title?: string },
  inDays: number,
): Promise<string> {
  const courseId = await seedCourse(db, org, title ? { title } : {});
  await enrolByHand(db, unnamed(org), { courseId, userId });
  await moveDue(db, userId, courseId, inDays);
  return courseId;
}

/** A learning path asks one person for a course within so many days. Gives the assignment. */
export async function pathAsks(
  db: TestDb,
  { org, userId, courseId }: { org: string; userId: string; courseId: string },
  inDays: number,
): Promise<string> {
  const path = await seedPath(db, org, [courseId]);
  const dueAt = endOfDay(inDays);
  const asked = await seedAssignment(db, org, path, { kind: 'person', userId }, { dueAt });
  // Only a day that was still ahead when it was given counts, so one that has passed is set here.
  await db.update(learningPathLearners).set({ dueAt }).where(eq(learningPathLearners.pathId, path));
  return asked;
}

export const moveDue = (db: TestDb, userId: string, courseId: string, inDays: number) =>
  db
    .update(enrolments)
    .set({ dueAt: endOfDay(inDays) })
    .where(and(eq(enrolments.userId, userId), eq(enrolments.courseId, courseId)));

/**
 * Another look on the same day: what is added, as the course and which reminder. An hour ago may
 * have been the day before, so it does not wait for one.
 */
export async function look(db: TestDb, org: string): Promise<[string | null, number][]> {
  await db
    .update(dueReminderSettings)
    .set({ lookedAt: sql`now()` })
    .where(eq(dueReminderSettings.organisationId, org));
  return lookNow(db, org, 0);
}

export async function lookNow(
  db: TestDb,
  org: string,
  minutes?: number,
): Promise<[string | null, number][]> {
  const before = await db.select().from(mailQueue);
  const added = await queueReminders(db, org, minutes);
  const known = new Set(before.map(({ id }) => id));
  const rows = (await db.select().from(mailQueue)).filter(({ id }) => !known.has(id));
  if (rows.length !== added) {
    throw new Error(`It said ${added} reminders and added ${rows.length}`);
  }
  return rows.map(({ courseId, key }) => [courseId, Number(key.split(' ').at(-1))]);
}

export const next = (db: TestDb): Promise<TakenEmail | undefined> =>
  takeEmail(db, { kinds: [COURSE_DUE] });

/** So many days pass for one course that waits in the queue: its due date with the key of it. */
export async function moveQueue(db: TestDb, userId: string, courseId: string, inDays: number) {
  await moveDue(db, userId, courseId, inDays);
  const day = endOfDay(inDays).toISOString().slice(0, 10);
  await db
    .update(mailQueue)
    .set({ key: sql`regexp_replace(${mailQueue.key}, ' [0-9-]{10} ', ${` ${day} `})` })
    .where(and(eq(mailQueue.userId, userId), eq(mailQueue.courseId, courseId)));
}
