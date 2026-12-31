import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { courses, enrolments, organisations, users } from '../schema.js';
import { courseCertificates as awards } from '../schema/course-certificates.js';
import type { Database } from '../sign-in.js';
import { visibleTo, type Learner } from './my-course.js';
import { notDeleted } from './not-deleted.js';

type Request = Learner & ({ courseId: string } | { certificateId: string });

/**
 * Find the owner's current award from a course, or recheck the same access at download time.
 * Match the recorded completion even if withdrawing a previous manual award failed. An
 * admin turning off future awards does not invalidate one that has already been earned.
 */
export async function ownCompletedCertificate(db: Database, who: Request) {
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
        eq(awards.completedAt, enrolments.completedAt),
        isNotNull(awards.issuedAt),
        isNull(awards.withdrawnAt),
      ),
    );
  return row?.recipient ? { ...row, recipient: row.recipient } : null;
}
