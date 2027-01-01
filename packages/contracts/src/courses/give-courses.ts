import { z } from 'zod';
import { OwnDueDate } from '../due-date.js';

/** The most people and courses of one save. A draft can only be given by itself. */
export const GIVE_COURSES_LIMITS = { people: 500, courses: 20 } as const;

/** The path of a refusal: what saving would do is not what the check said. Nothing was saved. */
export const GIVE_COURSES_CHANGED_SINCE = 'body.seen';

const lower = z.guid().transform((id) => id.toLowerCase());
const ids = (most: number) =>
  z
    .array(lower)
    .min(1)
    .max(most)
    .refine((all) => new Set(all).size === all.length, 'Name each one once');

/** Every course for every person. `due`: one date for all that is new, and nobody else's. */
export const GiveCoursesCheckBody = z.strictObject({
  userIds: ids(GIVE_COURSES_LIMITS.people),
  courseIds: ids(GIVE_COURSES_LIMITS.courses),
  due: OwnDueDate.optional(),
});
export type GiveCoursesCheckBody = z.infer<typeof GiveCoursesCheckBody>;

const Seen = z.string().regex(/^[\da-f]{64}$/);

/** The same once more, with the `seen` of the check. */
export const GiveCoursesBody = GiveCoursesCheckBody.extend({ seen: Seen });
export type GiveCoursesBody = z.infer<typeof GiveCoursesBody>;

const Count = z.int().min(0);

export const GiveCoursesCheckResponse = z.object({
  /** People and courses that can be used. */
  people: Count,
  courses: Count,
  /** Pairs of a person and a course that are saved. */
  new: Count,
  /** How many of `new` give back a course that was taken from the person. */
  returns: Count,
  /** Pairs that are there already, by hand or by a rule. They stay as they are. */
  existing: Count,
  /** For one course only: who has it already, and whether it is not published yet. */
  haveIt: z.array(z.guid()),
  isDraft: z.boolean(),
  /** People who are deactivated or gone, and courses that are not published or gone. */
  peopleLeftOut: z.array(z.guid()),
  coursesLeftOut: z.array(z.guid()),
  /** Whether learners are emailed about a course they get. */
  courseEmails: z.boolean(),
  /** Stands for exactly what would be saved now. Left out when that is nothing. */
  seen: Seen.optional(),
});
export type GiveCoursesCheckResponse = z.infer<typeof GiveCoursesCheckResponse>;

export const GiveCoursesResponse = z.object({ given: Count, existing: Count });
export type GiveCoursesResponse = z.infer<typeof GiveCoursesResponse>;
