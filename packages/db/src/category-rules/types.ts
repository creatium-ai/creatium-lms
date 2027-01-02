import { type NamedRuleTarget, type RuleTarget } from '../enrolment-rules/types.js';
import { type DueValues } from '../learning-paths/types.js';

/** People by where they belong. A course that gives a whole category could give itself. */
export type CategoryTarget = Exclude<RuleTarget, { kind: 'course' }>;

export interface RuleOfCategory {
  category: string;
  target: CategoryTarget;
}

export interface CategoryRuleRecord {
  id: string;
  /** As its courses have it. */
  category: string;
  target: Exclude<NamedRuleTarget, { kind: 'course' }>;
  due: DueValues;
  /** How many published courses it gives now. */
  courses: number;
  createdAt: Date;
}
