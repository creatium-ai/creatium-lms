import { z } from 'zod';
import { NO_CONTROL, oneLine } from './course.js';

/** The most groups and fields one lesson or module can name. */
export const MAX_PEOPLE_CONDITIONS = 10;
export const MAX_ANSWER_LENGTH = 200;

const Match = z.enum(['all', 'any']);
const answer = z.string().trim().min(1).max(MAX_ANSWER_LENGTH).refine(oneLine, NO_CONTROL);

/** Whom a lesson or a module opens for. What is not there any more asks for nothing. */
export const PeopleCondition = z.union([
  /** Who is in this group. */
  z.strictObject({ group: z.guid() }),
  /** Who has this in one of the company's own fields: the id of a choice, or the same text. */
  z.strictObject({ field: z.guid(), is: answer }),
]);
export type PeopleCondition = z.infer<typeof PeopleCondition>;

export const OpensFor = z.strictObject({
  /** All of the conditions, or any one of them. */
  match: Match,
  conditions: z.array(PeopleCondition).min(1).max(MAX_PEOPLE_CONDITIONS),
});
export type OpensFor = z.infer<typeof OpensFor>;

/** With the names of today. Null for what was removed: then nobody is kept out by it. */
export const ShownPeopleCondition = z.union([
  z.object({ group: z.guid(), name: z.string().nullable() }),
  z.object({
    field: z.guid(),
    is: z.string(),
    name: z.string().nullable(),
    /** What was chosen, in words. */
    answer: z.string().nullable(),
  }),
]);
export type ShownPeopleCondition = z.infer<typeof ShownPeopleCondition>;

/**
 * As an author reads it. Groups and fields that the caller may not see are left out, and `hidden`
 * says that there are some. Such a rule can only be changed by somebody who sees all of it.
 */
export const ShownOpensFor = z.object({
  match: Match,
  conditions: z.array(ShownPeopleCondition),
  hidden: z.boolean().optional(),
});
export type ShownOpensFor = z.infer<typeof ShownOpensFor>;
