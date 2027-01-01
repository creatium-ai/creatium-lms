import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { giveAfterMarking } from '../enrolment-rules/after-course.js';
import { lockRules } from '../enrolment-rules/due.js';
import { attempts, enrolments } from '../schema.js';
import { requireSeen } from '../seen-name.js';
import { type Database } from '../sign-in.js';
import { type ByHand } from './enrol-by-hand.js';
import { type EnrolmentRow } from './enrolments.js';

/** `day` as `YYYY-MM-DD`, where the person who marks is. */
export interface Mark {
  day: string;
  reason: string;
}

/**
 * `completed`: they completed it themselves, which nobody writes over. `mark_changed`: it was
 * marked, marked anew or undone since the sender saw it.
 */
type MarkRefusal = 'not_enrolled' | 'completed' | 'day_to_come' | 'mark_changed';

/** `given`: how many courses the person got that come after this one. */
export type MarkResult =
  | { status: 'marked'; enrolment: EnrolmentRow; changed: boolean; given: number }
  | { status: MarkRefusal };

export type TakeBackResult =
  | { status: 'taken_back'; enrolment: EnrolmentRow; changed: boolean }
  | { status: 'not_enrolled' | 'not_marked' | 'mark_changed' };

// Clocks are at most 14 hours ahead of UTC: there, today can already be tomorrow's date.
const isToCome = (day: string) =>
  sql<boolean>`${day}::date > ((now() + interval '14 hours') at time zone 'UTC')::date`;

// For the reports: an hour that is on the same day from Honolulu to Auckland, and never one still
// to come. Shortly after midnight far east that is the date before in UTC, so the day is kept too.
const atDay = (day: string) => sql`least((${day}::date + time '10:00') at time zone 'UTC', now())`;

const toColumns = (before: EnrolmentRow, { day, reason }: Mark) => ({
  completedAt: momentOf(before, day),
  completedReason: reason,
  completedDay: day,
});

/** The same day keeps its moment, so a new reason is not a new completion. */
const momentOf = (before: EnrolmentRow, day: string) =>
  before.completedDay === day ? sql`${enrolments.completedAt}` : atDay(day);

const markOn = ({ completedDay: day, completedReason: reason }: EnrolmentRow): Mark | null =>
  day === null || reason === null ? null : { day, reason };

const sameMark = (one: Mark | null, other: Mark | null): boolean =>
  one?.day === other?.day && one?.reason === other?.reason;

// Whoever would write the row waits, and a new attempt that only points at it does not.
const HOLD = 'no key update';

/** The person's enrolment while it stands. A removed one is neither marked nor taken back. */
const standing = ({ organisationId }: AuditActor, { courseId, userId }: ByHand) =>
  and(
    eq(enrolments.courseId, courseId),
    eq(enrolments.userId, userId),
    eq(enrolments.organisationId, organisationId),
    isNull(enrolments.removedAt),
  );

/** The mark asked for, and the one the sender saw there. Without `was` it is written as sent. */
type MarkAsked = ByHand & Mark & { was?: Mark | null };

/** Asking for the mark that is there already is a retry, whatever the sender last saw. */
function whyNotMarked(before: EnrolmentRow, asked: MarkAsked): MarkRefusal | undefined {
  const current = markOn(before);
  if (before.completedAt && !current) {
    return 'completed';
  }
  const moved = asked.was !== undefined && !sameMark(asked.was, current);
  return moved && !sameMark(asked, current) ? 'mark_changed' : undefined;
}

/**
 * Marks one person as having completed the course on a day, and keeps a record of who did and why.
 * Marking again puts the new day and reason in place of the old ones. It writes no attempt and no
 * score, so what the person did themselves stays as it was. Courses that come after this one are
 * given in the same step.
 */
export const markComplete = (
  db: Database,
  actor: AuditActor,
  asked: MarkAsked,
): Promise<MarkResult> =>
  db.transaction(async (tx) => {
    const { courseId, userId, day, reason } = asked;
    // First of all: an apply holds this lock while it writes enrolments.
    await lockRules(tx, actor.organisationId);
    const [held] = await tx
      .select({ enrolment: enrolments, isToCome: isToCome(day) })
      .from(enrolments)
      .where(standing(actor, asked))
      .for(HOLD);
    if (!held) {
      return { status: 'not_enrolled' };
    }
    const { enrolment: before } = held;
    const why = whyNotMarked(before, asked) ?? (held.isToCome ? 'day_to_come' : undefined);
    if (why) {
      return { status: why };
    }
    requireSeen('reason', reason, before.completedReason);
    if (sameMark(asked, markOn(before))) {
      return { status: 'marked', enrolment: before, changed: false, given: 0 };
    }
    const [enrolment] = await tx
      .update(enrolments)
      .set({ ...toColumns(before, { day, reason }), completedBy: actor.id })
      .where(eq(enrolments.id, before.id))
      .returning();
    const details = { courseId, day, reason };
    await recordAudit(tx, actor, {
      action: 'enrolment.marked_complete',
      targetId: userId,
      details,
    });
    const given = await giveAfterMarking(tx, enrolment);
    return { status: 'marked', enrolment, changed: true, given };
  });

/**
 * Holds what a completion writes, in its order: the course's own attempt, then the enrolment. A
 * completion being saved has then landed, and the next statement sees it, or it waits for this.
 */
async function holdMarked(tx: Transaction, actor: AuditActor, who: ByHand) {
  const own = tx.select({ id: enrolments.id }).from(enrolments).where(standing(actor, who));
  await tx
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.enrolmentId, own), isNull(attempts.itemId)))
    .orderBy(asc(attempts.number))
    .for(HOLD);
  const [held] = await tx.select().from(enrolments).where(standing(actor, who)).for(HOLD);
  return held;
}

/**
 * A renewal follows a completion. Where the mark was the only one, the renewal ends with it: marked
 * again, the course would otherwise give one certificate for the mark and another for the renewal.
 */
async function endRenewal(tx: Transaction, { id, completedAt }: EnrolmentRow): Promise<void> {
  if (completedAt === null) {
    await tx.execute(sql`update course_renewals set finished_at = now()
      where enrolment_id = ${id} and finished_at is null`);
  }
}

/**
 * Takes a mark back. The course is then completed only if the person completed it themselves. With
 * `was`, the mark the sender saw, it is that mark or none: gone already is what was asked for. A
 * course they have only because they had completed this one goes with it.
 */
export const takeBackMark = (
  db: Database,
  actor: AuditActor,
  { courseId, userId, was }: ByHand & { was?: Mark },
): Promise<TakeBackResult> =>
  db.transaction(async (tx) => {
    await lockRules(tx, actor.organisationId);
    const held = await holdMarked(tx, actor, { courseId, userId });
    if (!held) {
      return { status: 'not_enrolled' };
    }
    const current = markOn(held);
    if (!current) {
      return was
        ? { status: 'taken_back', enrolment: held, changed: false }
        : { status: 'not_marked' };
    }
    if (was && !sameMark(was, current)) {
      return { status: 'mark_changed' };
    }
    const byThemselves = sql`(select min(a.completed_at) from attempts a
      where a.enrolment_id = ${held.id} and a.item_id is null and a.past_item_id is null)`;
    const [enrolment] = await tx
      .update(enrolments)
      .set({
        completedAt: byThemselves,
        completedReason: null,
        completedDay: null,
        completedBy: null,
      })
      .where(eq(enrolments.id, held.id))
      .returning();
    await endRenewal(tx, enrolment);
    const details = { courseId };
    await recordAudit(tx, actor, { action: 'enrolment.mark_removed', targetId: userId, details });
    await giveAfterMarking(tx, enrolment);
    return { status: 'taken_back', enrolment, changed: true };
  });
