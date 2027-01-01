import { z } from 'zod';
import { LearnerProgress } from './courses/attempt.js';
import { PageQuery, pageOf } from './courses/paging.js';
import { OrgUnitStep } from './org-units.js';

/**
 * Who may not finish in time, in rules a person can check. Only for a course that is due within
 * `daysAhead` days and is not late yet, or that a learning path asked for earlier. Nothing is learned from data and no model is asked.
 */
export const RISK_RULES = {
  daysAhead: 30,
  /** Nothing done in the course for this many days, or never started since they last got it. */
  quietDays: 14,
  /** With this many days left or fewer, less than `littleShare` of what is open is done. */
  nearDays: 7,
  littleShare: 0.5,
} as const;

const Count = z.number().int().min(0);

/** Why someone is in the list. Every row has one or more, so nobody is named without a reason. */
export const RiskReason = z.discriminatedUnion('kind', [
  /** The day of a learning path has passed. Overdue only has who is late for a course itself. */
  z.object({ kind: z.literal('late_for_path') }),
  z.object({ kind: z.literal('not_started'), days: Count }),
  z.object({ kind: z.literal('inactive'), days: Count }),
  z.object({ kind: z.literal('little_done'), percent: Count, daysLeft: Count }),
  /** Lessons whose latest result is failed and that still have to be finished. */
  z.object({ kind: z.literal('failed'), lessons: Count.min(1) }),
]);
export type RiskReason = z.infer<typeof RiskReason>;

/** `unit`: only the people of this unit and the units below it. */
export const AtRiskQuery = PageQuery.extend({ unit: z.guid().optional() });
export type AtRiskQuery = z.infer<typeof AtRiskQuery>;

export const AtRiskLearner = LearnerProgress.pick({
  enrolmentId: true,
  userId: true,
  displayName: true,
  email: true,
}).extend({
  course: z.object({ id: z.guid(), title: z.string() }),
  /** The soonest day that asks for the course, also that of a learning path. */
  dueAt: z.iso.datetime(),
  reasons: z.array(RiskReason).min(1),
});
export type AtRiskLearner = z.infer<typeof AtRiskLearner>;

/** One page of them, the soonest due date first. The reader is never in it. */
export const AtRiskList = pageOf(AtRiskLearner).extend({ unit: OrgUnitStep.nullable() });
export type AtRiskList = z.infer<typeof AtRiskList>;
