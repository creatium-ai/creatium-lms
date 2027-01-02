import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { lockFollowers } from './followers.js';
import { notDeleted, notDeletedIn } from './not-deleted.js';
import { rowsOf, timeText } from './raw.js';
import { matchesRemovalReview } from './removal-review.js';

const { courses, enrolments, users } = schema;

export type EnrolmentRow = typeof enrolments.$inferSelect;

export interface EnrolmentTarget {
  organisationId: string;
  courseId: string;
  userId: string;
}

/** `changed` is false when it already was as asked, so nothing happened that needs a record. */
export type EnrolResult =
  | { status: 'enrolled'; enrolment: EnrolmentRow; changed: boolean }
  | { status: 'course_not_found' | 'person_not_found' | 'person_deactivated' };

async function whyNotEnrolled(db: Database, target: EnrolmentTarget): Promise<EnrolResult> {
  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, target.courseId),
        eq(courses.organisationId, target.organisationId),
        notDeleted,
      ),
    );
  if (!course) {
    return { status: 'course_not_found' };
  }
  const [person] = await db
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.id, target.userId), eq(users.organisationId, target.organisationId)));
  if (!person) {
    return { status: 'person_not_found' };
  }
  // With an active person, the course came back only after the enrolment looked for it.
  return { status: person.status === 'deactivated' ? 'person_deactivated' : 'course_not_found' };
}

const isEnrolment = ({ organisationId, courseId, userId }: EnrolmentTarget) =>
  and(
    eq(enrolments.userId, userId),
    eq(enrolments.courseId, courseId),
    eq(enrolments.organisationId, organisationId),
  );

/** The enrolment nothing had to be written for: it stands already, and by hand. */
// The `on conflict` of `enrol` has locked it all the same, so its dates hold still for the caller.
async function enrolledBefore(
  db: Database,
  target: EnrolmentTarget,
): Promise<EnrolmentRow | undefined> {
  const [row] = await db
    .select({ enrolment: enrolments })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.userId))
    .where(
      and(
        isEnrolment(target),
        eq(enrolments.byHand, true),
        isNull(enrolments.removedAt),
        ne(users.status, 'deactivated'),
      ),
    );
  return row?.enrolment;
}

interface WrittenEnrolment {
  id: string;
  userId: string;
  courseId: string;
  organisationId: string;
  byHand: boolean;
  completedAt: string | null;
  completedReason: string | null;
  completedDay: string | null;
  completedBy: string | null;
  removedAt: string | null;
  dueAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

const at = (time: string | null): Date | null => (time === null ? null : new Date(time));

const toRow = (written: WrittenEnrolment): EnrolmentRow => ({
  ...written,
  completedAt: at(written.completedAt),
  removedAt: at(written.removedAt),
  dueAt: at(written.dueAt),
  endsAt: at(written.endsAt),
  createdAt: new Date(written.createdAt),
});

/**
 * One person into one course, by hand. Again changes nothing; a removed row comes back, without
 * the due date it had.
 */
export const enrol = (db: Database, target: EnrolmentTarget): Promise<EnrolResult> =>
  db.transaction(async (tx) => {
    await lockFollowers(tx, target);
    return write(tx, target);
  });

async function write(db: Database, target: EnrolmentTarget): Promise<EnrolResult> {
  const written = await rowsOf<WrittenEnrolment>(
    db,
    sql`insert into enrolments (organisation_id, user_id, course_id)
        select u.organisation_id, u.id, c.id
        from users u, courses c
        where u.id = ${target.userId} and u.organisation_id = ${target.organisationId}
          and u.status <> 'deactivated'
          and c.id = ${target.courseId} and c.organisation_id = ${target.organisationId}
          and ${notDeletedIn('c')}
        for key share of u, c -- a delete of either waits, instead of failing this on the key
        on conflict (user_id, course_id) do update set removed_at = null, by_hand = true, due_at = null,
          -- A removed row comes back without the end it had; one a rule keeps holds on to it.
          ends_at = case when enrolments.removed_at is null then enrolments.ends_at end
          where enrolments.removed_at is not null or not enrolments.by_hand
        returning id::text as "id", user_id::text as "userId", course_id::text as "courseId",
          organisation_id::text as "organisationId", by_hand as "byHand",
          ${timeText(sql`enrolments.completed_at`)} as "completedAt",
          enrolments.completed_reason as "completedReason",
          enrolments.completed_day::text as "completedDay",
          enrolments.completed_by::text as "completedBy",
          ${timeText(sql`enrolments.removed_at`)} as "removedAt",
          ${timeText(sql`enrolments.due_at`)} as "dueAt",
          ${timeText(sql`enrolments.ends_at`)} as "endsAt",
          ${timeText(sql`enrolments.created_at`)} as "createdAt"`,
  );
  if (written.length === 0) {
    const enrolment = await enrolledBefore(db, target);
    return enrolment
      ? { status: 'enrolled', enrolment, changed: false }
      : whyNotEnrolled(db, target);
  }
  return { status: 'enrolled', enrolment: toRow(written[0]), changed: true };
}

/** What still covers a person whose enrolment by hand is taken back. */
export type KeptBy = 'rule' | 'path';

/** `kept_by_rule`: the hand part is gone, a rule or a learning path still covers the person. */
export type RemovalResult =
  | { status: 'removed'; enrolment: EnrolmentRow; changed: boolean }
  | { status: 'kept_by_rule'; enrolment: EnrolmentRow; changed: true; keptBy: KeptBy }
  | { status: 'not_enrolled' | 'held_by_rule' | 'held_by_path' | 'review_changed' };

async function coverOfEnrolment(
  tx: Database,
  { courseId, userId }: EnrolmentRow,
): Promise<KeptBy | null> {
  const [{ byRule, byPath }] = await rowsOf<{ byRule: boolean; byPath: boolean }>(
    tx,
    sql`select coalesce(bool_or(m.source = 'rule'), false) as "byRule",
               coalesce(bool_or(m.source = 'path'), false) as "byPath"
        from enrolment_rule_matches m
        where m.course_id = ${courseId} and m.user_id = ${userId}`,
  );
  if (byRule) {
    return 'rule';
  }
  return byPath ? 'path' : null;
}

/** Takes away what was given by hand. The row, its attempts and its completion stay. */
export function removeEnrolment(
  db: Database,
  target: EnrolmentTarget,
  review?: string,
): Promise<RemovalResult> {
  return db.transaction(async (tx) => {
    // Whether a rule covers the person must not change between the look and the write.
    await tx.execute(sql`select enrolment_rules_lock(${target.organisationId})`);
    const [current] = await tx.select().from(enrolments).where(isEnrolment(target)).for('update');
    if (!current) {
      return { status: 'not_enrolled' };
    }
    if (current.removedAt !== null) {
      return { status: 'removed', enrolment: current, changed: false };
    }
    if (review !== undefined && !(await matchesRemovalReview(tx, current, review))) {
      return { status: 'review_changed' };
    }
    const keptBy = await coverOfEnrolment(tx, current);
    const covered = keptBy !== null;
    if (covered && !current.byHand) {
      return { status: keptBy === 'rule' ? 'held_by_rule' : 'held_by_path' };
    }
    // This began before it had the lock: a course finished meanwhile was finished before it was lost.
    const removedAt = covered ? null : sql`greatest(now(), ${enrolments.completedAt})`;
    const [enrolment] = await tx
      .update(enrolments)
      .set({ byHand: !covered, dueAt: null, removedAt })
      .where(eq(enrolments.id, current.id))
      .returning();
    return covered
      ? { status: 'kept_by_rule', enrolment, changed: true, keptBy }
      : { status: 'removed', enrolment, changed: true };
  });
}
