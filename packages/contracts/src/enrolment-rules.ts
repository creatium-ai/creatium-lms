import { z } from 'zod';
import { pageOf, PageQuery } from './courses/paging.js';
import { ChangeDueBody, DeleteAssignmentDueQuery, DueDate } from './due-date.js';

export const ENROLMENT_RULE_KINDS = ['group', 'unit', 'organisation', 'course'] as const;

const Id = z.guid().toLowerCase();
const Count = z.number().int().min(0);

const GroupTarget = z.strictObject({ kind: z.literal('group'), groupId: Id });
// No default: whether the units below count is a choice the caller makes each time.
const UnitTarget = z.strictObject({
  kind: z.literal('unit'),
  orgUnitId: Id,
  includeDescendants: z.boolean(),
});
const OrganisationTarget = z.strictObject({ kind: z.literal('organisation') });
const CourseTarget = z.strictObject({
  kind: z.literal('course'),
  afterCourseId: Id,
  /** Whoever is enrolled in that course, for as long as they are. Left out: whoever finishes it. */
  enrolled: z.literal(true).optional(),
});

const Named = { name: z.string() };

/** People by where they belong: a group, a unit with or without the units below it, or everyone. */
export const MEMBER_TARGETS = [GroupTarget, UnitTarget, OrganisationTarget] as const;
export const NAMED_MEMBER_TARGETS = [
  GroupTarget.extend(Named),
  UnitTarget.extend(Named),
  OrganisationTarget,
] as const;

/** Who a rule enrols: people by where they belong, or whoever finishes or is in another course. */
export const EnrolmentRuleTarget = z.discriminatedUnion('kind', [...MEMBER_TARGETS, CourseTarget]);
export type EnrolmentRuleTarget = z.infer<typeof EnrolmentRuleTarget>;

export const EnrolmentRuleDryRunBody = z.strictObject({ target: EnrolmentRuleTarget });
export type EnrolmentRuleDryRunBody = z.infer<typeof EnrolmentRuleDryRunBody>;

/** A display summary of the ordered path, whose final step returns to the first course. */
export function summarizeCourseCircle(titles: readonly string[]): string {
  if (titles.length <= 5) {
    return titles.join(', ');
  }
  const shown = titles.slice(0, 3);
  return `${shown.join(', ')}, and ${titles.length - shown.length} more steps`;
}

/** Without `due`: no due date, or for a rule that is there already, the one it has. */
export const NewEnrolmentRuleBody = EnrolmentRuleDryRunBody.extend({ due: DueDate.optional() });
export type NewEnrolmentRuleBody = z.infer<typeof NewEnrolmentRuleBody>;

/** Another due date, or none, for everyone the rule covers. */
export const ChangeEnrolmentRuleBody = ChangeDueBody;
export type ChangeEnrolmentRuleBody = z.infer<typeof ChangeEnrolmentRuleBody>;

export const CourseRulesParams = z.object({ courseId: Id });
export type CourseRulesParams = z.infer<typeof CourseRulesParams>;

export const EnrolmentRuleParams = z.object({ courseId: Id, ruleId: Id });
export type EnrolmentRuleParams = z.infer<typeof EnrolmentRuleParams>;

export const DeleteEnrolmentRuleQuery = DeleteAssignmentDueQuery;

export const EnrolmentRulesQuery = PageQuery;
export type EnrolmentRulesQuery = z.infer<typeof EnrolmentRulesQuery>;

export const EnrolmentRule = z.object({
  id: Id,
  courseId: Id,
  target: z.discriminatedUnion('kind', [...NAMED_MEMBER_TARGETS, CourseTarget.extend(Named)]),
  due: DueDate,
  /** The category that gives this course, by a rule of its own. Only that one can be changed. */
  category: z.string().optional(),
  createdAt: z.iso.datetime(),
});
export type EnrolmentRule = z.infer<typeof EnrolmentRule>;

/** `created` is false when the course had this rule already and nothing changed. */
export const EnrolmentRuleSaved = EnrolmentRule.extend({ created: z.boolean() });
export type EnrolmentRuleSaved = z.infer<typeof EnrolmentRuleSaved>;

export const EnrolmentRulesPage = pageOf(EnrolmentRule);
export type EnrolmentRulesPage = z.infer<typeof EnrolmentRulesPage>;

/** What saving the rule would do now. A count, not a promise: people move in the meantime. */
export const EnrolmentRuleDryRun = z.object({
  /** People the target covers who are not deactivated. */
  people: Count,
  /** Of those, the ones who hold the course already. */
  alreadyEnrolled: Count,
  wouldEnrol: Count,
  /**
   * There when this very audience has the course by a rule already, with the due date of that rule.
   * Saving the same again changes nothing, and saving another due date is refused.
   */
  assigned: z.object({ due: DueDate }).optional(),
});
export type EnrolmentRuleDryRun = z.infer<typeof EnrolmentRuleDryRun>;
