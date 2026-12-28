import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { type Learner } from '../courses/my-course.js';
import { openTo } from './searched.js';

/** Where a lesson stands among those found. It says nothing of what was typed or is written. */
export interface LessonPlace {
  /** The words are in the title (0), only with the description (1), or only with the page (2). */
  tier: number;
  /** When the person got the course, to the microsecond. */
  at: string;
  courseId: string;
  scope: string;
  revision: number;
  module: number;
  item: number;
  /** Null for a course without modules, which is one lesson. */
  itemId: string | null;
}

/** Detect a cursor for another learner or course even after access is gone. Access is checked in SQL. */
export const scopeOf = ({ organisationId, userId }: Learner, courseId: string): string =>
  createHash('sha256').update(`${organisationId}:${userId}:${courseId}`).digest('hex');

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
 * A save can move lessons past this one without moving it. Check the revision even if the
 * words no longer match. If the whole course is gone or inaccessible, simply page past it.
 */
export const isStillThere = (learner: Learner, place: LessonPlace): SQL => {
  const sameLesson = sql`course_id = ${place.courseId}::uuid
    and item_id is not distinct from ${place.itemId}::uuid`;
  const samePlace = sql`(enrolled_at, modules_revision, module_position, item_position) =
    (${place.at}::timestamptz, ${place.revision}::int, ${place.module}::int, ${place.item}::int)`;
  return sql`coalesce(
    (select tier = ${place.tier}::int and ${samePlace} from hits where ${sameLesson}),
    (select ${samePlace} from searched where ${sameLesson}),
    not exists (select from enrolments join courses on courses.id = enrolments.course_id
      where courses.id = ${place.courseId}::uuid and ${openTo(learner)}))`;
};
