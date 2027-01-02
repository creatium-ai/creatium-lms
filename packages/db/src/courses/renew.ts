import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import {
  courseCertificates as awards,
  courseCertificateSettings as settings,
  courseRenewals,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { holdCourse } from './launch.js';
import { rowsOf } from './raw.js';
import { giveUpRound } from './sessions/gone.js';

export type RenewalRefusal =
  | 'not_found'
  | 'not_enrolled'
  | 'access_ended'
  | 'not_published'
  | 'certificates_off'
  | 'no_certificate'
  | 'no_expiry'
  | 'running'
  | 'too_early';

export type RenewalResult =
  | { status: 'started'; startedAt: Date; certificateId: string; expiresOn: string }
  | { status: RenewalRefusal };

/** The learner themselves: nobody renews for another person. */
export type Renewer = AuditActor & { id: string };

interface Asked {
  courseId: string;
  /** How many days before the expiry day a renewal may begin. */
  opensDays: number;
}

interface Standing {
  id: string;
  open: boolean;
  running: boolean;
}

/**
 * Holds what a completion writes, in its order: the attempts, then the enrolment. A lesson being
 * finished has then landed in the round it was done in, or it waits and finds that round over. The
 * enrolment is held so that a first launch, which only points at it, waits as well.
 */
async function holdRound(tx: Transaction, { id, organisationId }: Renewer, courseId: string) {
  const mine = sql`e.user_id = ${id} and e.course_id = ${courseId}
    and e.organisation_id = ${organisationId} and e.removed_at is null`;
  await tx.execute(sql`select 1 from attempts
    where enrolment_id = (select e.id from enrolments e where ${mine}) and number > 0
    order by number for update`);
  await tx.execute(sql`select 1 from enrolments e where ${mine} for update`);
  // Asked once both are held: another renewal may have begun while this waited.
  const [standing] = await rowsOf<Standing>(
    tx,
    sql`select e.id::text as "id", ${stillOpen()} as "open", exists (
          select 1 from course_renewals r where r.enrolment_id = e.id and r.finished_at is null
        ) as "running"
        from enrolments e join users u on u.id = e.user_id and u.status = 'active'
        where ${mine}`,
  );
  return standing as Standing | undefined;
}

/** The newest certificate the person holds, and how many days it has left. */
async function newestAward(tx: Transaction, enrolmentId: string) {
  const [award] = await tx
    .select({
      id: awards.id,
      issuedAt: awards.issuedAt,
      expiresOn: awards.expiresOn,
      daysLeft: sql<number | null>`${awards.expiresOn} - (now() at time zone 'UTC')::date`,
    })
    .from(awards)
    .where(and(eq(awards.enrolmentId, enrolmentId), isNull(awards.withdrawnAt)))
    .orderBy(desc(awards.completedAt))
    .limit(1);
  return award as typeof award | undefined;
}

// A change of the settings waits for the course, which this holds.
async function givesCertificates(tx: Transaction, courseId: string): Promise<boolean> {
  const [policy] = await tx
    .select({ enabled: settings.enabled })
    .from(settings)
    .where(eq(settings.courseId, courseId));
  return policy?.enabled === true;
}

/** The certificate to renew, or why it cannot be. */
async function toRenew(tx: Transaction, standing: Standing, asked: Asked) {
  if (!(await givesCertificates(tx, asked.courseId))) {
    return 'certificates_off';
  }
  const award = await newestAward(tx, standing.id);
  // One that waits for the person's name is not theirs yet, and is newer than any they have.
  if (!award?.issuedAt) {
    return 'no_certificate';
  }
  const { id: certificateId, expiresOn, daysLeft } = award;
  if (expiresOn === null) {
    return 'no_expiry';
  }
  if (standing.running) {
    return 'running';
  }
  return Number(daysLeft) > asked.opensDays ? 'too_early' : { certificateId, expiresOn };
}

/**
 * Sets the round that ended aside. Its rows keep their ids, results and times: only the lesson
 * moves to another column and the number goes below zero. A later round is above an earlier one,
 * and in each the course's own attempt is the highest, as the version before this reads them.
 */
async function setRoundAside(tx: Transaction, enrolmentId: string): Promise<void> {
  // A tool's next score replaces the one kept, so that is copied first.
  await tx.execute(sql`insert into lti_earlier_results (attempt_id, line_item_id, organisation_id,
      score_given, score_maximum, comment, activity_progress, grading_progress, scored_at, updated_at)
    select r.attempt_id, r.line_item_id, r.organisation_id, r.score_given, r.score_maximum,
      r.comment, r.activity_progress, r.grading_progress, r.scored_at, r.updated_at
    from lti_results r join attempts a on a.id = r.attempt_id
    where a.enrolment_id = ${enrolmentId} and a.number > 0`);
  // Nobody can hand these in or take them away any more, and they would fill the person's room.
  await tx.execute(sql`delete from hand_in_files f using attempts a
    where a.id = f.attempt_id and a.enrolment_id = ${enrolmentId} and a.number > 0
      and f.hand_in_id is null`);
  // The address of a package still open somewhere stops working.
  await tx.execute(sql`update scorm_launches l set expires_at = l.created_at
    from attempts a where a.id = l.attempt_id and a.enrolment_id = ${enrolmentId}
      and a.number > 0 and l.expires_at > now()`);
  await tx.execute(sql`update attempts set past_item_id = item_id, item_id = null,
      number = -2000000000 - number + 1000000 * (
        select count(*)::int from course_renewals r where r.enrolment_id = ${enrolmentId})
    where enrolment_id = ${enrolmentId} and number > 0`);
  // The lessons marked as completed by hand are to do again too.
  await tx.execute(sql`update lesson_marks set set_aside_at = now()
    where enrolment_id = ${enrolmentId} and set_aside_at is null`);
}

/**
 * Begins the course again for the person who asks, to renew their certificate. Finishing it writes
 * the new certificate, in the database. The first completion stays the course's completion.
 */
export const renewCourse = (db: Database, learner: Renewer, asked: Asked): Promise<RenewalResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = learner;
    const { courseId } = asked;
    await holdOpenCompany(tx, organisationId, 'share');
    const course = await holdCourse(tx, { organisationId, courseId });
    if (!course) {
      return { status: 'not_found' };
    }
    const standing = await holdRound(tx, learner, courseId);
    if (!standing) {
      return { status: 'not_enrolled' };
    }
    if (!standing.open || !course.published) {
      return { status: standing.open ? 'not_published' : 'access_ended' };
    }
    const award = await toRenew(tx, standing, asked);
    if (typeof award === 'string') {
      return { status: award };
    }
    const { certificateId } = award;
    const [{ startedAt }] = await tx
      .insert(courseRenewals)
      .values({ organisationId, enrolmentId: standing.id, certificateId })
      .returning({ startedAt: courseRenewals.startedAt });
    await setRoundAside(tx, standing.id);
    const enrolmentId = standing.id;
    await giveUpRound(tx, { organisationId, courseId, enrolmentId, userId: learner.id });
    await recordAudit(tx, learner, {
      action: 'enrolment.renewed',
      targetId: learner.id,
      details: { courseId },
    });
    return { status: 'started', startedAt, ...award };
  });
