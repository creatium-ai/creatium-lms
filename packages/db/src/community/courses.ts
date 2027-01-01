import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { type CommunityMe } from './names.js';

/** Whether this person is in the course `c` now, as every other way into a course asks it. */
export const isIn = (userId: SQL): SQL => sql`(c.published and exists (select 1 from enrolments e
  where e.course_id = c.id and e.organisation_id = c.organisation_id and e.user_id = ${userId}
    and e.removed_at is null and ${stillOpen()}))`;

/**
 * Whether the course `c` has a space that this person may read. Its people and those who run
 * courses, unless the space of this course is off.
 */
const isOpen = (me: CommunityMe): SQL => sql`${notDeletedIn('c')}
  and not exists (select 1 from community_courses s where s.course_id = c.id and not s.enabled)
  and (${me.runsCourses === true}::boolean or ${isIn(sql`${me.id}::uuid`)})`;

/** For a post `p` in a course. */
export const inOpenCourse = (me: CommunityMe): SQL => sql`exists (select 1 from courses c
  where c.id = p.course_id and c.organisation_id = p.organisation_id and ${isOpen(me)})`;

export interface CommunityCourse {
  id: string;
  title: string;
}

/** The course whose space this is. Undefined for a course where the person can't read posts. */
export async function communityCourse(
  db: Database,
  me: CommunityMe,
  courseId: string,
): Promise<CommunityCourse | undefined> {
  const [course] = await rowsOf<CommunityCourse>(
    db,
    sql`select c.id::text as id, c.title from courses c where c.id = ${courseId}
      and c.organisation_id = ${me.organisationId} and ${isOpen(me)}`,
  );
  return course as typeof course | undefined;
}
