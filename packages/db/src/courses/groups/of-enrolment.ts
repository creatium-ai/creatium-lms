import { sql } from 'drizzle-orm';
import { enrolments } from '../../schema.js';

/** The names alone, never who else is in them. For a read of `enrolments`. */
export const groupsOfEnrolment = sql<string[] | null>`(
  select json_agg(g.name order by lower(g.name))
  from course_group_members m join course_groups g on g.id = m.group_id
  where m.user_id = ${enrolments.userId} and m.course_id = ${enrolments.courseId})`;
