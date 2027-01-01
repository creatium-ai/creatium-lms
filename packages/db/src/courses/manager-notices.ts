import { sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import type { Database } from '../sign-in.js';
import { NOTICES, tellPeople } from './join-notices.js';
import { type CourseKey, holdCourse } from './join-rules.js';
import { rowsOf } from './raw.js';
import { managerOf } from './request-manager.js';
import { stillAsks } from './waitlist.js';

/** A direct manager answers it, and that one was not told yet. */
const untold = sql`r.waiting_since is null and ${stillAsks}
  and ${managerOf} is not null and ${managerOf} is distinct from r.told_manager_id`;

const AT_ONCE = 100;
export const coursesToTellManagersOf = (db: Database): Promise<CourseKey[]> =>
  rowsOf<CourseKey>(
    db,
    sql`select r.course_id::text as "courseId", r.organisation_id::text as "organisationId"
      from course_requests r
      where ${untold} and ${openOrganisation(sql`r.organisation_id`)}
      group by r.course_id,r.organisation_id order by min(r.created_at) limit ${AT_ONCE}`,
  );

/**
 * Tells each direct manager once of the requests they answer now. Somebody who became the manager
 * since is told as well.
 */
export const tellManagersOfRequests = (db: Database, key: CourseKey): Promise<boolean> =>
  db.transaction(async (tx) => {
    const course = await holdCourse(tx, key);
    if (!course) {
      return false;
    }
    const told = await rowsOf<{ manager: string }>(
      tx,
      sql`update course_requests r set told_manager_id=${managerOf}
        where r.course_id=${key.courseId} and ${untold}
        returning r.told_manager_id::text as manager`,
    );
    const managers = new Set(told.map(({ manager }) => manager));
    await tellPeople(tx, { ...key, ...course }, [...managers], NOTICES.toAnswerForTeam);
    return managers.size > 0;
  });
