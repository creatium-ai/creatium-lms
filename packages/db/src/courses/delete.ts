import { and, eq, or, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { recordRulesGone } from '../enrolment-rules/after-course.js';
import {
  enrolmentRules,
  enrolments,
  courses,
  learningPathCourses,
  notifications,
} from '../schema.js';
import { type Database } from '../sign-in.js';
import { endUploadsOf } from '../videos/end-uploads.js';
import { holdForItems } from './modules/publish.js';

export type CourseDeleteResult = 'deleted' | 'not_found' | 'has_enrolments';

/** `published_meanwhile`: it was a draft when the caller saw it. */
export type DeleteSeenResult = CourseDeleteResult | 'published_meanwhile';

/** What the caller saw before it deleted a course. Left out: it does not say. */
export interface CourseSeenToDelete {
  wasPublished?: boolean;
}

/** Anyone, ever: what they did stays, and the course with it. */
export async function wasEnrolledIn(tx: Transaction, courseId: string): Promise<boolean> {
  const [one] = await tx
    .select({ id: enrolments.id })
    .from(enrolments)
    .where(eq(enrolments.courseId, courseId))
    .limit(1);
  return one !== undefined;
}

/**
 * A rule of a deleted course would go on enrolling people in it, and a path would name it. A rule
 * for whoever finishes it would wait for nobody, and is recorded on the course it gave, too.
 */
async function letGo(tx: Transaction, actor: AuditActor, courseId: string) {
  const here = eq(notifications.organisationId, actor.organisationId);
  await tx
    .update(notifications)
    .set({ courseId: null })
    .where(and(here, eq(notifications.courseId, courseId)));
  await tx
    .update(notifications)
    .set({ audienceCourseId: null })
    .where(and(here, eq(notifications.audienceCourseId, courseId)));
  const { afterCourseId } = enrolmentRules;
  const rules = await tx
    .delete(enrolmentRules)
    .where(or(eq(enrolmentRules.courseId, courseId), eq(afterCourseId, courseId)))
    .returning({
      id: enrolmentRules.id,
      given: enrolmentRules.courseId,
      byCategory: enrolmentRules.categoryRuleId,
    });
  const waiting = rules.filter(({ given }) => given !== courseId);
  await recordRulesGone(tx, actor, courseId, waiting);
  const paths = await tx
    .delete(learningPathCourses)
    .where(eq(learningPathCourses.courseId, courseId))
    .returning({ id: learningPathCourses.pathId });
  // The rules of its category come back when it is published there again.
  const lost = rules.filter(({ byCategory }) => byCategory === null);
  return { ruleIds: lost.map(({ id }) => id), pathIds: paths.map(({ id }) => id) };
}

/**
 * Only a course nobody was ever enrolled in goes; anything else would hide what people did. All of
 * it is kept for `restoreCourse`, but for its enrolment rules, those that wait for it, its places
 * in learning paths and the uploads that were not finished. Since those rules do not come back, a
 * course that was a draft when it was seen stays when somebody published it meanwhile.
 */
export const deleteCourse = (
  db: Database,
  actor: AuditActor,
  id: string,
  { wasPublished }: CourseSeenToDelete = {},
): Promise<DeleteSeenResult> =>
  db.transaction(async (tx) => {
    // An enrolment asks for a share of the course, so none is written between this and the end.
    const course = await holdForItems(tx, actor.organisationId, id, 'update');
    if (!course) {
      return 'not_found';
    }
    if (wasPublished === false && course.published) {
      return 'published_meanwhile';
    }
    if (await wasEnrolledIn(tx, id)) {
      return 'has_enrolments';
    }
    const gone = await letGo(tx, actor, id);
    await endUploadsOf(tx, id);
    const deletedBy = actor.type === 'scim_token' ? null : actor.id;
    await tx
      .update(courses)
      .set({ published: false, deletedAt: sql`now()`, deletedBy })
      .where(eq(courses.id, id));
    const details = { name: course.title, ...gone };
    // The time now: a deletion that began before another may still get the course after it.
    const at = sql<Date>`clock_timestamp()`;
    await recordAudit(tx, actor, { action: 'course.deleted', targetId: id, details }, at);
    return 'deleted';
  });
