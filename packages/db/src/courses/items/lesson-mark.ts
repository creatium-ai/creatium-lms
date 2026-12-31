import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { giveAfterMarking } from '../../enrolment-rules/after-course.js';
import { lockRules } from '../../enrolment-rules/due.js';
import { attempts, enrolments, lessonMarks } from '../../schema.js';
import { requireSeen } from '../../seen-name.js';
import { type Database } from '../../sign-in.js';
import { type ByHand } from '../enrol-by-hand.js';
import { type EnrolmentRow } from '../enrolments.js';
import { holdCourse } from '../launch.js';
import { findItem } from './launch.js';
import { addUpEnrolment } from './total.js';

export interface LessonOfPerson extends ByHand {
  itemId: string;
}

export type LessonMarkRow = typeof lessonMarks.$inferSelect;

/** How the lesson and its course stand after the change. */
export interface LessonStanding {
  mark: LessonMarkRow | null;
  /** By the person themselves or by a mark. */
  lessonCompleted: boolean;
  courseCompletedAt: Date | null;
  changed: boolean;
}

/**
 * `completed`: they completed the lesson themselves. `mark_changed`: somebody else marked it, or
 * marked it anew, since the sender looked.
 */
export type MarkLessonResult =
  | ({ status: 'marked'; given: number } & LessonStanding)
  | { status: 'not_enrolled' | 'lesson_not_found' | 'completed' | 'mark_changed' };

export type UnmarkLessonResult =
  | ({ status: 'taken_back' } & LessonStanding)
  | { status: 'not_enrolled' | 'lesson_not_found' | 'mark_changed' };

type Attempt = typeof attempts.$inferSelect;
const HOLD = 'no key update';

/**
 * The person's enrollment while it stands. The caller holds the lock of the rules, which every
 * removal takes first, so it stands until the end of the transaction.
 */
async function standing(tx: Transaction, actor: AuditActor, { courseId, userId }: ByHand) {
  const [row] = await tx
    .select()
    .from(enrolments)
    .where(
      and(
        eq(enrolments.courseId, courseId),
        eq(enrolments.userId, userId),
        eq(enrolments.organisationId, actor.organisationId),
        isNull(enrolments.removedAt),
      ),
    );
  return row as EnrolmentRow | undefined;
}

/**
 * Holds the attempt at the course and then the one at the lesson, in the order of every writer, and
 * gives the second. What was being saved has landed by then, or waits for this.
 */
async function holdLesson(
  tx: Transaction,
  enrolmentId: string,
  itemId: string,
): Promise<Attempt | undefined> {
  const rows = await tx
    .select()
    .from(attempts)
    .where(
      and(
        eq(attempts.enrolmentId, enrolmentId),
        or(isNull(attempts.itemId), eq(attempts.itemId, itemId)),
      ),
    )
    .orderBy(asc(attempts.number))
    .for(HOLD);
  return rows.find((row) => row.itemId !== null);
}

const markOf = async (tx: Transaction, enrolmentId: string, itemId: string) => {
  const [mark] = await tx
    .select()
    .from(lessonMarks)
    .where(and(eq(lessonMarks.enrolmentId, enrolmentId), eq(lessonMarks.itemId, itemId)));
  return mark as LessonMarkRow | undefined;
};

const completedAtOf = async (tx: Transaction, enrolmentId: string): Promise<Date | null> => {
  const [row] = await tx
    .select({ completedAt: enrolments.completedAt })
    .from(enrolments)
    .where(eq(enrolments.id, enrolmentId));
  return row.completedAt;
};

interface Marking {
  enrolment: EnrolmentRow;
  item: { id: string; title: string };
  reason: string;
}

/** Saves the mark, and adds the course up as after any other lesson. */
async function saveMark(
  tx: Transaction,
  actor: AuditActor,
  { enrolment, item, reason }: Marking,
): Promise<MarkLessonResult> {
  const { id: enrolmentId, courseId, userId: targetId } = enrolment;
  const { id: itemId, title: lesson } = item;
  requireSeen('reason', reason);
  const [mark] = await tx
    .insert(lessonMarks)
    .values({
      ...{ organisationId: actor.organisationId, enrolmentId, itemId },
      ...{ reason, markedBy: actor.id },
    })
    .returning();
  const finished = await addUpEnrolment(tx, enrolmentId);
  const details = { courseId, itemId, lesson, reason };
  await recordAudit(tx, actor, { action: 'enrolment.lesson_marked', targetId, details });
  const given = finished ? await giveAfterMarking(tx, enrolment) : 0;
  const courseCompletedAt = await completedAtOf(tx, enrolmentId);
  return {
    status: 'marked',
    ...{ mark, lessonCompleted: true, courseCompletedAt, changed: true, given },
  };
}

/**
 * Marks one lesson as completed for one person. It writes no attempt at the lesson, no time and no
 * score. The course adds up as after any other lesson: its progress, its completion, and the courses
 * that come after it.
 */
export const markLesson = (
  db: Database,
  actor: AuditActor,
  { reason, ...lesson }: LessonOfPerson & { reason: string },
): Promise<MarkLessonResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    const { courseId, itemId } = lesson;
    // The rules, then the course, then the attempts: the order of every writer.
    await lockRules(tx, organisationId);
    const course = await holdCourse(tx, { organisationId, courseId });
    const enrolment = course && (await standing(tx, actor, lesson));
    if (!enrolment) {
      return { status: 'not_enrolled' };
    }
    const item = await findItem(tx, lesson);
    if (!item) {
      return { status: 'lesson_not_found' };
    }
    // How far the course is stands in its own attempt, which nobody may have begun yet.
    const enrolmentId = enrolment.id;
    await tx.insert(attempts).values({ organisationId, enrolmentId }).onConflictDoNothing();
    const attempt = await holdLesson(tx, enrolmentId, itemId);
    const there = await markOf(tx, enrolmentId, itemId);
    if (there) {
      // The same again is a retry.
      return there.reason === reason
        ? {
            ...{ status: 'marked', mark: there, lessonCompleted: true, changed: false, given: 0 },
            courseCompletedAt: enrolment.completedAt,
          }
        : { status: 'mark_changed' };
    }
    if (attempt?.completedAt) {
      return { status: 'completed' };
    }
    return saveMark(tx, actor, { enrolment, item, reason });
  });

/** The course's own attempt goes too where only marks had made it: the person never opened a lesson. */
const dropUnopened = (tx: Transaction, enrolmentId: string) =>
  tx.execute(sql`delete from attempts own
    where own.enrolment_id = ${enrolmentId} and own.item_id is null and own.completed_at is null
      and own.time_spent_seconds = 0 and own.state = '{}'::jsonb
      and not exists (select 1 from attempts a
        where a.enrolment_id = own.enrolment_id and a.item_id is not null)
      and not exists (select 1 from lesson_marks m where m.enrolment_id = own.enrolment_id)`);

/**
 * Takes back the mark the sender saw, and nothing else. A lesson the person finished themselves
 * stays completed, and so does a course that was completed. A mark that is gone already is what was
 * asked for.
 */
export const unmarkLesson = (
  db: Database,
  actor: AuditActor,
  { markId, ...lesson }: LessonOfPerson & { markId: string },
): Promise<UnmarkLessonResult> =>
  db.transaction(async (tx) => {
    const { courseId, userId, itemId } = lesson;
    await lockRules(tx, actor.organisationId);
    const enrolment = await standing(tx, actor, lesson);
    if (!enrolment) {
      return { status: 'not_enrolled' };
    }
    const item = await findItem(tx, lesson);
    if (!item) {
      return { status: 'lesson_not_found' };
    }
    const attempt = await holdLesson(tx, enrolment.id, itemId);
    const there = await markOf(tx, enrolment.id, itemId);
    const after = {
      status: 'taken_back' as const,
      ...{ mark: null, lessonCompleted: Boolean(attempt?.completedAt) },
    };
    if (!there) {
      return { ...after, courseCompletedAt: enrolment.completedAt, changed: false };
    }
    if (there.id !== markId.toLowerCase()) {
      return { status: 'mark_changed' };
    }
    await tx.delete(lessonMarks).where(eq(lessonMarks.id, there.id));
    await addUpEnrolment(tx, enrolment.id);
    await dropUnopened(tx, enrolment.id);
    const details = { courseId, itemId, lesson: item.title };
    await recordAudit(tx, actor, {
      action: 'enrolment.lesson_mark_removed',
      targetId: userId,
      details,
    });
    const courseCompletedAt = await completedAtOf(tx, enrolment.id);
    return { ...after, courseCompletedAt, changed: true };
  });
