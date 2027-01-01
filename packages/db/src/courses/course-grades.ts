import { and, eq, isNull, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { lockRules } from '../enrolment-rules/due.js';
import { courses, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { wholeOrganisation } from '../unit-scope.js';
import { findGradedCourse, type GradedCourse, type GradeExtras } from './graded-lessons.js';
import { isNewestAnswer, scoreOf } from './hand-ins/rows.js';
import { isRequired } from './items/shown.js';
import { settleCourse } from './items/total.js';
import { notDeleted } from './not-deleted.js';
import { rowsOf } from './raw.js';

interface LessonPolicy {
  itemId: string;
  weight: number;
  categoryId?: string;
}

export type GradePolicy =
  { enabled: false } | ({ enabled: true; weights: readonly LessonPolicy[] } & GradeExtras);

export interface CourseGradingRow extends GradedCourse {
  /** Somebody already has a score in it. */
  hasScores: boolean;
}

interface CourseKey {
  organisationId: string;
  courseId: string;
}

const policyOf = ({
  enabled,
  lessons,
  passPercent,
  categories,
  levels,
}: GradedCourse): GradePolicy =>
  enabled
    ? {
        enabled,
        weights: lessons.map(({ id: itemId, ...lesson }) => ({ ...lesson, itemId })),
        passPercent,
        categories,
        levels,
      }
    : { enabled };

/** A policy as text that is the same for the same policy, whatever the order of its lessons. */
const textOf = (policy: GradePolicy): string =>
  policy.enabled
    ? JSON.stringify([
        policy.weights.map((row) => [row.itemId, row.weight, row.categoryId ?? null]).sort(),
        policy.passPercent ?? null,
        (policy.categories ?? []).map(({ id, name, weight }) => [id, name, weight]),
        (policy.levels ?? []).map(({ name, from }) => [name, from]),
      ])
    : 'off';

/** Also false where one names a lesson that the other does not. */
const same = (left: GradePolicy, right: GradePolicy): boolean => textOf(left) === textOf(right);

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
          or exists (select 1 from grade_corrections g where g.attempt_id = a.id
            and g.score is not null)
          or r.record::text ~ '"scaled": ?-?[0-9]'
          or exists (select 1 from question_tries t
            where t.attempt_id = a.id and t.score is not null)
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

/**
 * Held to the end. A save of its lessons holds the course too, so none comes or goes meanwhile. The
 * enrolment rules lock comes first, as `settleCourse` asks.
 */
async function holdLiveCourse(
  tx: Transaction,
  key: CourseKey,
): Promise<{ hasModules: boolean; published: boolean } | undefined> {
  await lockRules(tx, key.organisationId);
  const [held] = await tx
    .select({ hasModules: courses.hasModules, published: courses.published })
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
  return held;
}

/** A course that is one thing of its own has no item, and nothing to weigh. */
async function writePolicy(tx: Transaction, key: CourseKey, policy: GradePolicy): Promise<void> {
  const { courseId, organisationId } = key;
  await tx
    .update(courses)
    .set({
      gradesEnabled: policy.enabled,
      ...(policy.enabled && {
        gradePassPercent: policy.passPercent ?? null,
        gradeCategories: policy.categories ?? [],
        gradeLevels: policy.levels ?? [],
      }),
    })
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  if (policy.enabled) {
    await tx.execute(sql`update course_items i set grade_weight = w.weight,
        grade_category_id = w."categoryId"
      from jsonb_to_recordset(${JSON.stringify(policy.weights)}::jsonb)
        as w("itemId" uuid, weight integer, "categoryId" uuid)
      where i.id = w."itemId" and i.course_id = ${courseId}
        and i.organisation_id = ${organisationId} and i.removed_at is null
        and (i.grade_weight, i.grade_category_id) is distinct from (w.weight, w."categoryId")`);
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

/** Only lessons can be put in categories, or be done without the course being completed. */
const needsLessons = (policy: GradePolicy): boolean =>
  policy.enabled && (policy.passPercent !== undefined || (policy.categories ?? []).length > 0);

const hasPassGrade = (policy: GradePolicy): boolean =>
  policy.enabled && policy.passPercent !== undefined;

/** Why an edit cannot be saved over what there is now, or null where it can. */
function refusal(current: GradedCourse, hasModules: boolean, edit: Edit) {
  if (!hasModules && needsLessons(edit.settings)) {
    return 'has_no_lessons' as const;
  }
  const isSeen = same(policyOf(current), edit.was) && namesTheLessons(current, edit.settings);
  return isSeen ? null : ('changed_meanwhile' as const);
}

/**
 * Turns grades on or off and says how they are made. No result changes: a grade is worked out each
 * time it is read. Whoever a pass grade kept from completing the course, and now does not, is
 * finished in the same step; nobody loses a completion. A retry has no extra audit entry.
 */
export function saveCourseGrading(db: Database, actor: AuditActor, edit: Edit) {
  return db.transaction(async (tx) => {
    const key = { courseId: edit.courseId, organisationId: actor.organisationId };
    const held = await holdLiveCourse(tx, key);
    const current = held ? await readCourseGrading(tx, key) : undefined;
    if (!held || !current) {
      return null;
    }
    const now = policyOf(current);
    if (same(now, edit.settings)) {
      return current;
    }
    const refused = refusal(current, held.hasModules, edit);
    if (refused) {
      return refused;
    }
    await writePolicy(tx, key, edit.settings);
    await recordAudit(tx, actor, {
      action: 'course.updated',
      targetId: key.courseId,
      details: { changed: ['grades'] },
    });
    if (held.published && hasPassGrade(now)) {
      await settleCourse(tx, key.courseId);
    }
    return (await readCourseGrading(tx, key)) ?? null;
  });
}
