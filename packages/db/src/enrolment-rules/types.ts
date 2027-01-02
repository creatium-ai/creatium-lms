import { type DueValues } from '../learning-paths/types.js';

/** Whoever finishes that course, or with `enrolled` whoever is enrolled in it, while they are. */
export interface AfterCourse {
  kind: 'course';
  afterCourseId: string;
  enrolled?: true | undefined;
}

export type RuleTarget =
  | { kind: 'group'; groupId: string }
  | { kind: 'unit'; orgUnitId: string; includeDescendants: boolean }
  | { kind: 'organisation' }
  | AfterCourse;

export type NamedRuleTarget =
  | { kind: 'group'; groupId: string; name: string }
  | { kind: 'unit'; orgUnitId: string; includeDescendants: boolean; name: string }
  | { kind: 'organisation' }
  | (AfterCourse & { name: string });

export interface RuleRecord {
  id: string;
  courseId: string;
  target: NamedRuleTarget;
  due: DueValues;
  /** The category whose rule gives this course. Only that rule can be changed. */
  category?: string;
  createdAt: Date;
}

/** The last rule of a page. `at` is when it was made as text, to the microsecond. */
export interface RuleKey {
  at: string;
  id: string;
}

export interface RuleOfCourse {
  organisationId: string;
  courseId: string;
  target: RuleTarget;
}
