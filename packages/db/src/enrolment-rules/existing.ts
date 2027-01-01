import { and, eq, isNull } from 'drizzle-orm';
import { same } from '../create-once.js';
import { enrolmentRules } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findEnrolmentRule } from './read.js';
import { type RuleOfCourse, type RuleRecord, type RuleTarget } from './types.js';

export const columnsOf = (target: RuleTarget) => ({
  kind: target.kind,
  groupId: target.kind === 'group' ? target.groupId : null,
  orgUnitId: target.kind === 'unit' ? target.orgUnitId : null,
  afterCourseId: target.kind === 'course' ? target.afterCourseId : null,
  onEnrolled: target.kind === 'course' && target.enrolled === true,
  includeDescendants: target.kind === 'unit' && target.includeDescendants,
});

/** The rule made for the course by hand for exactly this audience, if there is one. */
export async function existingRule(
  db: Database,
  { courseId, target }: RuleOfCourse,
): Promise<RuleRecord | undefined> {
  const columns = columnsOf(target);
  const [found] = await db
    .select({ id: enrolmentRules.id })
    .from(enrolmentRules)
    .where(
      and(
        eq(enrolmentRules.courseId, courseId),
        eq(enrolmentRules.kind, columns.kind),
        same(enrolmentRules.groupId, columns.groupId),
        same(enrolmentRules.orgUnitId, columns.orgUnitId),
        same(enrolmentRules.afterCourseId, columns.afterCourseId),
        eq(enrolmentRules.onEnrolled, columns.onEnrolled),
        eq(enrolmentRules.includeDescendants, columns.includeDescendants),
        isNull(enrolmentRules.categoryRuleId),
      ),
    );
  return found && findEnrolmentRule(db, found.id);
}
