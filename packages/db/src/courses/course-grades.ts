import { and, eq, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { courses, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { wholeOrganisation } from '../unit-scope.js';
import { findGradedCourse, type GradedCourse } from './graded-lessons.js';
import { isNewestAnswer, scoreOf } from './hand-ins/rows.js';
import { isRequired } from './items/shown.js';
import { notDeleted } from './not-deleted.js';
import { rowsOf } from './raw.js';

export type GradePolicy =
  { enabled: false } | { enabled: true; weights: readonly { itemId: string; weight: number }[] };

export interface CourseGradingRow extends GradedCourse {
  /** Somebody already has a score in it. */
  hasScores: boolean;
}

interface CourseKey {
  organisationId: string;
  courseId: string;
}

const policyOf = ({ enabled, lessons }: GradedCourse): GradePolicy =>
  enabled
    ? { enabled, weights: lessons.map(({ id, weight }) => ({ itemId: id, weight })) }
    : { enabled };

/** Also false where one names a lesson that the other does not. */
function same(left: GradePolicy, right: GradePolicy): boolean {
  if (!left.enabled || !right.enabled) {
    return left.enabled === right.enabled;
  }
  const weights = new Map(left.weights.map(({ itemId, weight }) => [itemId, weight]));
  return (
    weights.size === right.weights.length &&
    right.weights.every(({ itemId, weight }) => weights.get(itemId) === weight)
  );
}

/**
 * Whether someone enrolled now has a score in a lesson that can count, also one from before they
 * renewed their certificate. A cmi5 record is searched as text: `jsonb` refuses some characters
 * that content may send.
 */
async function hasScores(db: Database, { organisationId, courseId }: CourseKey): Promise<boolean> {
  const [found] = await rowsOf<{ any: boolean }>(
    db,
    sql`select exists (
      select 1 from enrolments e
      join courses c on c.id = e.course_id
      join attempts a on a.enrolment_id = e.id
      left join course_items i on i.id = coalesce(a.item_id, a.past_item_id)
      left join scorm_attempts s on s.attempt_id = a.id
      left join cmi5_registrations r on r.attempt_id = a.id
      left join lti_results l on l.attempt_id = a.id
      left join lti_earlier_results o on o.attempt_id = a.id
      where e.course_id = ${courseId} and e.organisation_id = ${organisationId}
        and e.removed_at is null and (i.id is null or ${isRequired()})
        and c.deleted_at is null
        and (s.score_scaled is not null or l.score_given is not null or o.score_given is not null
          or r.record::text ~ '"scaled": ?-?[0-9]'
          or exists (select 1 from hand_ins where hand_ins.attempt_id = a.id
            and ${scoreOf} is not null and ${isNewestAnswer(sql`a.id`)}))
    ) as "any"`,
  );
  return found.any;
}

/** The settings of a course as an author edits them. */
export async function readCourseGrading(
  db: Database,
  key: CourseKey,
): Promise<CourseGradingRow | undefined> {
  const course = await findGradedCourse(db, wholeOrganisation(key.organisationId), key.courseId);
  return course && { ...course, hasScores: await hasScores(db, key) };
}

/** Held to the end. A save of its lessons holds the course too, so none comes or goes meanwhile. */
async function holdLiveCourse(tx: Transaction, key: CourseKey): Promise<boolean> {
  const held = await tx
    .select({ id: courses.id })
    .from(courses)
    .innerJoin(organisations, eq(organisations.id, courses.organisationId))
    .where(
      and(
        eq(courses.id, key.courseId),
        eq(courses.organisationId, key.organisationId),
        notDeleted,
        isNull(organisations.closedAt),
      ),
    )
    .for('no key update', { of: courses });
  return held.length > 0;
}

/** A course that is one thing of its own has no item, and nothing to weigh. */
async function writePolicy(tx: Transaction, key: CourseKey, policy: GradePolicy): Promise<void> {
  const { courseId, organisationId } = key;
  await tx
    .update(courses)
    .set({ gradesEnabled: policy.enabled })
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  if (policy.enabled) {
    await tx.execute(sql`update course_items i set grade_weight = w.weight
      from jsonb_to_recordset(${JSON.stringify(policy.weights)}::jsonb)
        as w("itemId" uuid, weight integer)
      where i.id = w."itemId" and i.course_id = ${courseId}
        and i.organisation_id = ${organisationId} and i.removed_at is null
        and i.grade_weight <> w.weight`);
  }
}

interface Edit {
  courseId: string;
  settings: GradePolicy;
  was: GradePolicy;
}

/** A change names the lessons there are now. One that came or went since was not seen. */
function namesTheLessons({ lessons }: GradedCourse, policy: GradePolicy): boolean {
  if (!policy.enabled) {
    return true;
  }
  const ids = new Set(policy.weights.map(({ itemId }) => itemId));
  return ids.size === lessons.length && lessons.every(({ id }) => ids.has(id));
}

/**
 * Turns grades on or off and says what each lesson counts. No result changes: a grade is worked
 * out each time it is read. A retry of the same edit has no extra audit entry.
 */
export function saveCourseGrading(db: Database, actor: AuditActor, edit: Edit) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const isLive = await holdLiveCourse(tx, key);
    const current = isLive ? await readCourseGrading(tx, key) : undefined;
    if (!current) {
      return null;
    }
    const now = policyOf(current);
    if (same(now, edit.settings)) {
      return current;
    }
    if (!same(now, edit.was) || !namesTheLessons(current, edit.settings)) {
      return 'changed_meanwhile' as const;
    }
    await writePolicy(tx, key, edit.settings);
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['grades'] },
    });
    return (await readCourseGrading(tx, key)) ?? null;
  });
}
