import { sql, type SQL } from 'drizzle-orm';
import { type Learner } from '../courses/my-course.js';

/** Where a lesson stands among those found. It says nothing of what was typed or is written. */
export interface LessonPlace {
  /** The words are in the title (0), only with the description (1), or only with the page (2). */
  tier: number;
  /** When the person got the course, to the microsecond. */
  at: string;
  courseId: string;
  module: number;
  item: number;
  /** Null for a course without modules, which is one lesson. */
  itemId: string | null;
}

const NO_ITEM = '00000000-0000-0000-0000-000000000000';
/** Never null, or nothing would come after a course without modules. */
const itemOf = (id: SQL): SQL => sql`coalesce(${id}, ${sql.raw(`'${NO_ITEM}'`)}::uuid)`;

/** The order of the lessons found. The newest course comes first, and in it the order of its lessons. */
export const BY_PLACE = sql`tier, enrolled_at desc, course_id, module_position, item_position,
  ${itemOf(sql`item_id`)}`;

export const isAfter = ({ tier, at, courseId, module, item, itemId }: LessonPlace): SQL => sql`
  (tier > ${tier}::int or tier = ${tier}::int and (
    enrolled_at < ${at}::timestamptz or enrolled_at = ${at}::timestamptz and
      (course_id, module_position, item_position, ${itemOf(sql`item_id`)}) >
      (${courseId}::uuid, ${module}::int, ${item}::int, ${itemOf(sql`${itemId}::uuid`)})))`;

/** Whether the lesson is where it was in its course, for one whose words are not found any more. */
const isInCourse = (
  { organisationId }: Learner,
  { courseId, module, item, itemId }: LessonPlace,
): SQL =>
  itemId === null
    ? sql`exists (select from courses c where c.id = ${courseId} and not c.has_modules
        and c.organisation_id = ${organisationId})`
    : sql`exists (select from course_items i join course_modules m on m.id = i.module_id
        where i.id = ${itemId} and i.course_id = ${courseId} and i.removed_at is null
          and i.organisation_id = ${organisationId}
          and i.position = ${item} and m.position = ${module})`;

/**
 * Whether the lesson still has this place among the `hits`. When it has not, to go on from here
 * would leave a lesson out or show one twice.
 */
export const isStillThere = (learner: Learner, place: LessonPlace): SQL => sql`coalesce(
  (select (tier, enrolled_at, module_position, item_position) =
      (${place.tier}::int, ${place.at}::timestamptz, ${place.module}::int, ${place.item}::int)
    from hits where course_id = ${place.courseId}::uuid
      and item_id is not distinct from ${place.itemId}::uuid),
  ${isInCourse(learner, place)})`;
