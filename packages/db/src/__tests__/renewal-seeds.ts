import { and, eq, sql } from 'drizzle-orm';
import { renewCourse } from '../courses/renew.js';
import * as schema from '../schema.js';
import { type SeededEnrolment } from './course-seeds.js';
import { type TestDb } from './test-db.js';

const { attempts, courseCertificates, courseCertificateSettings, courseRenewals, users } = schema;

type Who = Pick<SeededEnrolment, 'id' | 'organisationId' | 'userId' | 'courseId'>;

/** The course gives certificates, and the person has a name to put on one. */
export async function giveCertificates(db: TestDb, who: Who, validForMonths: number | null = 12) {
  const { courseId, organisationId, userId } = who;
  await db
    .insert(courseCertificateSettings)
    .values({ courseId, organisationId, enabled: true, validForMonths });
  await db.update(users).set({ displayName: 'Amelia Rose' }).where(eq(users.id, userId));
}

export const awardsOf = (db: TestDb, { id }: Pick<Who, 'id'>) =>
  db
    .select()
    .from(courseCertificates)
    .where(eq(courseCertificates.enrolmentId, id))
    .orderBy(courseCertificates.completedAt);

export const renewalsOf = (db: TestDb, { id }: Pick<Who, 'id'>) =>
  db
    .select()
    .from(courseRenewals)
    .where(eq(courseRenewals.enrolmentId, id))
    .orderBy(courseRenewals.startedAt);

/** The day this many days from today, as dates are kept. */
export const dayIn = (days: number): string =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** The newest certificate of the person now expires in this many days. */
export async function expiresIn(db: TestDb, who: Pick<Who, 'id'>, days: number | null) {
  const newest = (await awardsOf(db, who)).at(-1);
  await db
    .update(courseCertificates)
    .set({
      expiresOn: days === null ? null : dayIn(days),
      completedOn: sql`least(${courseCertificates.completedOn}, ${dayIn(Math.min(days ?? 0, 0) - 400)}::date)`,
    })
    .where(eq(courseCertificates.id, newest?.id ?? ''));
}

export const renew = (db: TestDb, { organisationId, userId, courseId }: Who, opensDays = 60) =>
  renewCourse(db, { id: userId, organisationId, requestId: 'req-renew' }, { courseId, opensDays });

/** The attempts of the round that runs, the course's own first. */
export const roundOf = async (db: TestDb, { id }: Pick<Who, 'id'>) =>
  db
    .select()
    .from(attempts)
    .where(and(eq(attempts.enrolmentId, id), sql`${attempts.number} > 0`))
    .orderBy(attempts.number);
