import { and, desc, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { courses, enrolments, organisations, users } from '../schema.js';
import { courseCertificates as awards } from '../schema/course-certificates.js';
import type { Database } from '../sign-in.js';
import { stillAssigned } from './access.js';
import { visibleTo, type Learner } from './my-course.js';
import { notDeleted } from './not-deleted.js';

type Request = Learner & ({ courseId: string } | { certificateId: string });

/** The one of the first completion stays with it, and each renewal has its own. */
const givenByRenewal = sql`exists (select 1 from course_renewals r
  where r.enrolment_id = ${awards.enrolmentId} and r.finished_at = ${awards.completedAt})`;

async function issued(db: Database, who: Request) {
  const [row] = await db
    .select({
      certificateId: awards.id,
      company: awards.company,
      course: awards.course,
      recipient: awards.recipient,
      completedAt: awards.completedAt,
      completedOn: awards.completedOn,
      expiresOn: awards.expiresOn,
      courseId: courses.id,
      assigned: stillAssigned(sql`${enrolments}`),
    })
    .from(awards)
    .innerJoin(enrolments, eq(enrolments.id, awards.enrolmentId))
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(organisations, eq(organisations.id, awards.organisationId))
    .where(
      and(
        'certificateId' in who ? eq(awards.id, who.certificateId) : eq(courses.id, who.courseId),
        eq(awards.organisationId, who.organisationId),
        eq(users.organisationId, who.organisationId),
        eq(courses.organisationId, who.organisationId),
        visibleTo(who),
        notDeleted,
        eq(users.status, 'active'),
        isNull(organisations.closedAt),
        or(eq(awards.completedAt, enrolments.completedAt), givenByRenewal),
        isNotNull(awards.issuedAt),
        isNull(awards.withdrawnAt),
      ),
    )
    .orderBy(desc(awards.completedAt))
    .limit(1);
  return row?.recipient ? { ...row, recipient: row.recipient } : null;
}

const usableName = sql<string>`public.course_certificate_name(${users.displayName})`;

/**
 * A name saved in the same moment as the completion can miss the award it belongs to: neither
 * transaction sees the other. The award then waits here until its owner asks for it.
 */
async function releaseWaiting(db: Database, who: Learner): Promise<void> {
  await db
    .update(awards)
    .set({ recipient: usableName, issuedAt: sql`now()` })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        eq(enrolments.id, awards.enrolmentId),
        eq(awards.organisationId, who.organisationId),
        eq(users.organisationId, who.organisationId),
        eq(users.id, who.userId),
        eq(users.status, 'active'),
        isNull(enrolments.removedAt),
        isNull(awards.issuedAt),
        isNull(awards.withdrawnAt),
        isNotNull(usableName),
      ),
    );
}

/**
 * Find the owner's newest award from a course, or recheck the same access at download time.
 * Match the recorded completion even if withdrawing a previous manual award failed. An
 * admin turning off future awards does not invalidate one that has already been earned.
 */
export async function ownCompletedCertificate(db: Database, who: Request) {
  // That of a course is the newest, and one that waits is newer than any found before it.
  const found = 'certificateId' in who ? await issued(db, who) : null;
  if (found) {
    return found;
  }
  await releaseWaiting(db, who);
  // Also when nothing was released here: another request may just have done it.
  return issued(db, who);
}
