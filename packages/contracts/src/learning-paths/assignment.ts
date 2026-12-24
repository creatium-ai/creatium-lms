import { z } from 'zod';
import { pageOf, PageQuery } from '../courses/paging.js';
import { DueDate } from '../due-date.js';
import { EnrolmentRule, EnrolmentRuleTarget } from '../enrolment-rules.js';

const Id = z.guid();

const PersonTarget = z.strictObject({ kind: z.literal('person'), userId: Id });

/** Who is given a path: one person, or whoever a group, a unit or the organisation holds. */
export const AssignmentTarget = z.discriminatedUnion('kind', [
  PersonTarget,
  ...EnrolmentRuleTarget.options,
]);
export type AssignmentTarget = z.infer<typeof AssignmentTarget>;

const NamedTarget = z.discriminatedUnion('kind', [
  PersonTarget.extend({ name: z.string() }),
  ...EnrolmentRule.shape.target.options,
]);

export const AssignmentParams = z.object({ pathId: Id, assignmentId: Id });
export type AssignmentParams = z.infer<typeof AssignmentParams>;

export const NewAssignmentBody = z.strictObject({ target: AssignmentTarget, due: DueDate });
export type NewAssignmentBody = z.infer<typeof NewAssignmentBody>;

/** A new due date for everyone the assignment gives the path to. */
export const ChangeAssignmentBody = z.strictObject({ due: DueDate });
export type ChangeAssignmentBody = z.infer<typeof ChangeAssignmentBody>;

export const Assignment = z.object({
  id: Id,
  pathId: Id,
  target: NamedTarget,
  due: DueDate,
  createdAt: z.iso.datetime(),
});
export type Assignment = z.infer<typeof Assignment>;

/** `created` is false when the path was given to this target already and nothing changed. */
export const AssignmentSaved = Assignment.extend({ created: z.boolean() });
export type AssignmentSaved = z.infer<typeof AssignmentSaved>;

export const AssignmentsQuery = PageQuery;
export type AssignmentsQuery = z.infer<typeof AssignmentsQuery>;

export const AssignmentsPage = pageOf(Assignment);
export type AssignmentsPage = z.infer<typeof AssignmentsPage>;
