import { id, oneOf } from './audit-roles.js';
import { ENROLMENT_RULE_KINDS } from './schema/enrolment-rules.js';

const DUE_KINDS = ['none', 'fixed', 'relative'] as const;
export type DueKind = (typeof DUE_KINDS)[number];
/** `due` is there when the rule came with a due date, or got another one. */
export type RuleOnCourse = {
  ruleId: string;
  kind: (typeof ENROLMENT_RULE_KINDS)[number];
  /** The course people finish first, for a rule that waits for one. */
  afterCourseId?: string;
  /** Being enrolled in that course is enough. */
  enrolled?: 'yes';
  due?: DueKind;
};

export const dueKind = (due: DueKind | undefined): { due?: DueKind } =>
  due === undefined ? {} : { due: oneOf(DUE_KINDS, due, 'a due date kind') };

export const ruleOnCourse = (given: RuleOnCourse): RuleOnCourse => ({
  ruleId: id(given.ruleId),
  kind: oneOf(ENROLMENT_RULE_KINDS, given.kind, 'a rule kind'),
  ...(given.afterCourseId === undefined ? {} : { afterCourseId: id(given.afterCourseId) }),
  ...(given.enrolled === undefined ? {} : { enrolled: 'yes' as const }),
  ...dueKind(given.due),
});
