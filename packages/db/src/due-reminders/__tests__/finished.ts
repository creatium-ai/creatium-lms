import { and, eq } from 'drizzle-orm';
import { type TestDb } from '../../__tests__/test-db.js';
import { takeEmail } from '../../mail-queue/index.js';
import { courseCertificates, courseRenewals, enrolments } from '../../schema.js';
import { TEAM_FINISHED } from '../settings.js';
import { monday, team } from './managers.js';

const HOUR = 3_600_000;

/** A moment of last week, counted from its Monday at midnight UTC. */
export const lastWeek = (days: number, hours = 9) =>
  new Date(monday(1).getTime() + (days * 24 + hours) * HOUR);
export const dayOf = (time: Date) => time.toISOString().slice(0, 10);

/** One manager and one person who finished First aid last Tuesday, with only these emails on. */
export async function finishedTeam(db: TestDb) {
  const w = await team(db);
  const theirs = (userId: string, courseId: string) =>
    and(eq(enrolments.userId, userId), eq(enrolments.courseId, courseId));
  const change = (values: Partial<typeof enrolments.$inferInsert>, userId = w.someone) =>
    db.update(enrolments).set(values).where(theirs(userId, w.course));
  /** Somebody finishes a new course. */
  const finish = async (userId: string, title: string, completedAt = lastWeek(1)) => {
    const courseId = await w.give(userId, title, -30);
    await db.update(enrolments).set({ completedAt }).where(theirs(userId, courseId));
    return courseId;
  };
  /** A certificate for finishing again, as a renewal writes it. */
  const renew = async (completedAt: Date, withdrawnAt: Date | null = null) => {
    const [{ id }] = await db.select().from(enrolments).where(theirs(w.someone, w.course));
    await db.insert(courseCertificates).values({
      ...{ organisationId: w.org, enrolmentId: id, completedAt, withdrawnAt },
      ...{ completedOn: dayOf(completedAt), company: 'Acme', course: 'First aid' },
    });
  };
  /** The same while the course gives no certificates: only the renewal itself is there. */
  const renewWithout = async (finishedAt: Date) => {
    const [{ id }] = await db.select().from(enrolments).where(theirs(w.someone, w.course));
    const [{ id: certificateId }] = await db
      .select()
      .from(courseCertificates)
      .where(eq(courseCertificates.enrolmentId, id));
    const ids = { organisationId: w.org, enrolmentId: id, certificateId };
    await db.insert(courseRenewals).values({ ...ids, finishedAt });
  };
  const take = async () => {
    await w.look();
    const email = await takeEmail(db, { kinds: [TEAM_FINISHED] });
    if (!email) {
      throw new Error('Missing email about who finished');
    }
    return email;
  };
  await w.settings({ managersSince: null, completionsSince: monday(2) });
  await change({ completedAt: lastWeek(1) });
  return { ...w, change, finish, renew, renewWithout, take };
}

export type FinishedTeam = Awaited<ReturnType<typeof finishedTeam>>;
