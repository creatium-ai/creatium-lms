import { and, eq, isNull, isNotNull } from 'drizzle-orm';
import { type AuditActor, recordAudit } from '../audit.js';
import { courses, enrolments, organisations, users } from '../schema.js';
import {
  courseCertificateSettings as settings,
  courseCertificates as awards,
} from '../schema/course-certificates.js';
import type { Database } from '../sign-in.js';
import { notDeleted } from './not-deleted.js';

export type CertificatePolicy =
  { enabled: false } | { enabled: true; validForMonths: number | null };

interface CourseKey {
  organisationId: string;
  courseId: string;
}

const liveCourse = (db: Database, key: CourseKey) =>
  db
    .select({ courseId: courses.id })
    .from(courses)
    .innerJoin(organisations, eq(organisations.id, courses.organisationId))
    .where(
      and(
        eq(courses.id, key.courseId),
        eq(courses.organisationId, key.organisationId),
        notDeleted,
        isNull(organisations.closedAt),
      ),
    );

async function policyOf(db: Database, key: CourseKey): Promise<CertificatePolicy> {
  const [row] = await db
    .select()
    .from(settings)
    .where(
      and(eq(settings.courseId, key.courseId), eq(settings.organisationId, key.organisationId)),
    );
  return row?.enabled ? { enabled: true, validForMonths: row.validForMonths } : { enabled: false };
}

export async function readCertificateSettings(db: Database, key: CourseKey) {
  const [course] = await liveCourse(db, key);
  return course ? policyOf(db, key) : null;
}

function same(left: CertificatePolicy, right: CertificatePolicy): boolean {
  if (!left.enabled || !right.enabled) {
    return left.enabled === right.enabled;
  }
  return left.validForMonths === right.validForMonths;
}

interface Edit {
  courseId: string;
  settings: CertificatePolicy;
  was: CertificatePolicy;
}

/** Serialize the initial insert too. A retry of the same edit has no extra audit entry.
 * Existing certificates retain the expiry date that was agreed when earned. */
export function saveCertificateSettings(db: Database, actor: AuditActor, edit: Edit) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const [course] = await liveCourse(tx, key).for('no key update', { of: courses });
    if (!course) {
      return null;
    }
    const current = await policyOf(tx, key);
    const next = edit.settings;
    if (same(current, next)) {
      return current;
    }
    if (!same(current, edit.was)) {
      return 'changed_meanwhile' as const;
    }
    const changes = {
      enabled: next.enabled,
      validForMonths: next.enabled ? next.validForMonths : null,
    };
    await tx
      .insert(settings)
      .values({ ...key, ...changes })
      .onConflictDoUpdate({ target: settings.courseId, set: changes });
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['certificates'] },
    });
    return next;
  });
}

interface OwnAward {
  organisationId: string;
  userId: string;
  certificateId: string;
}

/** No lookup by an arbitrary user's id on the wire. Unissued rows have no printable name. */
export async function readMyCourseCertificate(db: Database, who: OwnAward) {
  const [row] = await db
    .select({
      company: awards.company,
      course: awards.course,
      recipient: awards.recipient,
      completedOn: awards.completedOn,
      expiresOn: awards.expiresOn,
      timeZone: users.timeZone,
      withdrawnAt: awards.withdrawnAt,
    })
    .from(awards)
    .innerJoin(enrolments, eq(enrolments.id, awards.enrolmentId))
    .innerJoin(users, eq(users.id, enrolments.userId))
    .innerJoin(organisations, eq(organisations.id, awards.organisationId))
    .where(
      and(
        eq(awards.id, who.certificateId),
        eq(awards.organisationId, who.organisationId),
        eq(users.id, who.userId),
        eq(users.status, 'active'),
        isNull(organisations.closedAt),
        isNotNull(awards.issuedAt),
      ),
    );
  return row && row.recipient !== null ? { ...row, recipient: row.recipient } : null;
}
