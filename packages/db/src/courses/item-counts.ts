import { sql } from 'drizzle-orm';
import { courses, enrolments } from '../schema.js';
import { isForThem } from './items/for-people.js';
import { markedLesson } from './items/marked.js';
import { isShown } from './items/shown.js';

/** Required lessons for the learner in the course now and how many the learner has completed. */
export interface ItemCounts {
  total: number;
  completed: number;
  /** How many more are optional. Left out when none are. */
  optional?: number;
}

/** Null for a course that is not made of modules. For a read of `courses` with `enrolments`. */
export const itemCounts = sql<ItemCounts | null>`case when ${courses.hasModules} then (
  select jsonb_strip_nulls(jsonb_build_object(
    'total', count(*) filter (where not i.optional),
    'completed', count(*) filter (where not i.optional
      and (a.completed_at is not null or ${markedLesson(enrolments.id, sql`i.id`)})),
    'optional', nullif(count(*) filter (where i.optional), 0)))
  from course_items i
  left join attempts a on a.item_id = i.id and a.enrolment_id = ${enrolments.id}
  where i.course_id = ${courses.id} and ${isShown()}
    and ${isForThem(sql`i`, sql`enrolments`)}) end`;
