import { sql, type SQL } from 'drizzle-orm';
import { type Learner } from '../courses/my-course.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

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

/**
 * Whether the lesson still has this place in its course. When it has not, the lessons around it
 * were counted anew too, and to go on from here would leave one out or show one twice.
 */
export async function isStillThere(
  db: Database,
  { organisationId }: Learner,
  { courseId, module, item, itemId }: LessonPlace,
): Promise<boolean> {
  const lesson =
    itemId === null
      ? sql`select from courses c where c.id = ${courseId} and not c.has_modules
          and c.organisation_id = ${organisationId}`
      : sql`select from course_items i join course_modules m on m.id = i.module_id
          where i.id = ${itemId} and i.course_id = ${courseId} and i.removed_at is null
            and i.organisation_id = ${organisationId}
            and i.position = ${item} and m.position = ${module}`;
  const [{ there }] = await rowsOf<{ there: boolean }>(db, sql`select exists (${lesson}) as there`);
  return there;
}
