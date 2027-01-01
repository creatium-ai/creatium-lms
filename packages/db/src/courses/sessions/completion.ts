import { and, eq, gt, isNull, sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { giveAfterMarking } from '../../enrolment-rules/after-course.js';
import {
  attempts,
  courseCertificates as awards,
  courseRenewals,
  enrolments,
  sessionSignUps,
} from '../../schema.js';
import { saveContentResult } from '../content-result.js';
import { addUpEnrolment } from '../items/total.js';
import { type PersonOnDate, presentElsewhere } from './for-trainers.js';

/**
 * Completes the lesson as any other result does, and keeps which completions came from this mark:
 * those of this very moment.
 */
export async function complete(tx: Transaction, { signUp, enrolmentId }: PersonOnDate) {
  const said = { completed: true, progress: null, totalTimeSeconds: 0 };
  const attempt = await saveContentResult(tx, signUp.attemptId, said);
  await tx
    .update(sessionSignUps)
    .set({
      lessonDoneAt: sql`(select done.completed_at from attempts done
        where done.id = ${signUp.attemptId} and done.completed_at = now())`,
      courseDoneAt: sql`(select max(done.completed_at) from attempts done
        where done.enrolment_id = ${enrolmentId} and done.item_id is null
          and done.completed_at = now())`,
    })
    .where(eq(sessionSignUps.id, signUp.id));
  return attempt?.events ?? [];
}

const withdraw = (tx: Transaction, enrolmentId: string, completedAt: SQL) =>
  tx
    .update(awards)
    .set({ withdrawnAt: sql`now()`, shared: false })
    .where(
      and(
        eq(awards.enrolmentId, enrolmentId),
        sql`${awards.completedAt} = ${completedAt}`,
        isNull(awards.withdrawnAt),
      ),
    );

/** A renewal that this completion finished runs again. Being present later gives the certificate. */
const renewAgain = (tx: Transaction, enrolmentId: string, finishedAt: SQL) =>
  tx
    .update(courseRenewals)
    .set({ finishedAt: null })
    .where(
      and(
        eq(courseRenewals.enrolmentId, enrolmentId),
        sql`${courseRenewals.finishedAt} = ${finishedAt}`,
      ),
    );

/** The course is open again, and so is what came with its completion: a certificate, the next course. */
async function reopenCourse(tx: Transaction, { signUp, enrolmentId }: PersonOnDate): Promise<void> {
  const gaveIt = sql`(select given.course_done_at from session_sign_ups given
    where given.id = ${signUp.id})`;
  const reopened = await tx
    .update(attempts)
    .set({ completedAt: null })
    .where(
      and(
        eq(attempts.enrolmentId, enrolmentId),
        gt(attempts.number, 0),
        isNull(attempts.itemId),
        sql`${attempts.completedAt} = ${gaveIt}`,
      ),
    )
    .returning({ id: attempts.id });
  if (reopened.length === 0) {
    return;
  }
  await withdraw(tx, enrolmentId, gaveIt);
  await renewAgain(tx, enrolmentId, gaveIt);
  // One marked as completed by hand stays completed: that mark says so.
  const [enrolment] = await tx
    .update(enrolments)
    .set({ completedAt: null })
    .where(
      and(
        eq(enrolments.id, enrolmentId),
        isNull(enrolments.completedReason),
        sql`${enrolments.completedAt} = ${gaveIt}`,
      ),
    )
    .returning();
  if (enrolment as typeof enrolment | undefined) {
    await giveAfterMarking(tx, enrolment);
  }
}

/**
 * Takes back the completion that this mark gave, and no other. What a renewal set aside is the
 * record of an earlier round and stays as it is, and so does the certificate of that round.
 */
export async function reopen(tx: Transaction, person: PersonOnDate): Promise<void> {
  const { signUp, enrolmentId } = person;
  const [other] = await presentElsewhere(tx, signUp);
  if (other as typeof other | undefined) {
    // They were there on another date as well, so the lesson stays done, now because of that one.
    await tx
      .update(sessionSignUps)
      .set({
        lessonDoneAt: sql`coalesce(lesson_done_at, (select given.lesson_done_at
          from session_sign_ups given where given.id = ${signUp.id}))`,
        courseDoneAt: sql`coalesce(course_done_at, (select given.course_done_at
          from session_sign_ups given where given.id = ${signUp.id}))`,
      })
      .where(eq(sessionSignUps.id, other.id));
    return;
  }
  const reopened = await tx
    .update(attempts)
    .set({ completedAt: null, progress: 0 })
    .where(
      and(
        eq(attempts.id, signUp.attemptId),
        gt(attempts.number, 0),
        sql`${attempts.completedAt} = (select given.lesson_done_at from session_sign_ups given
          where given.id = ${signUp.id})`,
      ),
    )
    .returning({ id: attempts.id });
  if (reopened.length > 0) {
    await reopenCourse(tx, person);
    await addUpEnrolment(tx, enrolmentId);
  }
}
