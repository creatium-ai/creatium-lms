import { sql } from 'drizzle-orm';
import { type Remembered } from './coach-memory.js';
import { notDeletedIn } from './courses/not-deleted.js';
import { rowsOf } from './courses/raw.js';
import { type Database } from './sign-in.js';

/** The learner may still delete notes when the company or site disables memory. */
export async function hasCoachNotes(
  db: Database,
  { organisationId, userId }: Remembered,
): Promise<boolean> {
  const [found] = await rowsOf(
    db,
    sql`select 1 from launch_results r
    join attempts a on a.id = r.attempt_id
    join enrolments e on e.id = a.enrolment_id
    where e.user_id = ${userId} and e.organisation_id = ${organisationId}
      and r.coach_note is not null limit 1`,
  );
  return !!found;
}

/** A finished launch still counts when it predates memory or its note is gone. */
export async function countPracticeVisits(
  db: Database,
  { organisationId, userId }: Remembered,
  courseId: string,
): Promise<number> {
  const [row] = await rowsOf<{ visits: number }>(
    db,
    sql`
    select count(*)::int as visits from enrolments e
    join attempts a on a.enrolment_id = e.id
    join launch_results r on r.attempt_id = a.id
    join courses c on c.id = e.course_id
    where e.organisation_id = ${organisationId} and e.user_id = ${userId}
      and e.course_id = ${courseId} and e.removed_at is null and ${notDeletedIn('c')}`,
  );
  return row.visits;
}
