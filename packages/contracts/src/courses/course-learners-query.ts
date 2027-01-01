import { z } from 'zod';
import { LearnerFileFields } from './learner-file-fields.js';
import { PageQuery } from './paging.js';

/**
 * Which people of a course. `late`: past their due date now. `not_finished`: every other than the
 * finished, the late ones too. `not_started`: unfinished with no course attempt.
 * Only `all` includes people removed from the course.
 */
export const LearnerStatus = z.enum(['all', 'finished', 'late', 'not_finished', 'not_started']);
export type LearnerStatus = z.infer<typeof LearnerStatus>;

/**
 * Which people of one course, and of them only those of a team with the teams below it, or only
 * those of a group, or of a group or set of groups of the course itself. A person reads about teams
 * and groups they may see, and no others.
 */
const LEARNER_FILTER = {
  status: LearnerStatus.default('all'),
  unitId: z.guid().optional(),
  groupId: z.guid().optional(),
  courseGroupId: z.guid().optional(),
  courseGroupSetId: z.guid().optional(),
};
interface OneOf {
  unitId?: string;
  groupId?: string;
  courseGroupId?: string;
  courseGroupSetId?: string;
}
const notBoth = ({ unitId, groupId, courseGroupId, courseGroupSetId }: OneOf): boolean =>
  [unitId, groupId, courseGroupId, courseGroupSetId].filter((id) => id !== undefined).length <= 1;
const NOT_BOTH = { path: ['groupId'], error: 'Choose a team or a group, not both' };

/** The filter alone, for a change of everyone it leaves. */
export const LearnersWho = z.strictObject(LEARNER_FILTER).refine(notBoth, NOT_BOTH);

export const CourseLearnersQuery = PageQuery.extend(LEARNER_FILTER).refine(notBoth, NOT_BOTH);
export type CourseLearnersQuery = z.infer<typeof CourseLearnersQuery>;

/** The list's filters without its pages, and optional columns in file order. */
export const LearnersFileQuery = z
  .strictObject({
    ...LEARNER_FILTER,
    fields: LearnerFileFields.optional(),
  })
  .refine(notBoth, NOT_BOTH);
export type LearnersFileQuery = z.infer<typeof LearnersFileQuery>;
