import { sql } from 'drizzle-orm';
import { listOf } from '../../groups/member-changes.js';
import { rowsOf } from '../raw.js';
import { type HeldCourse } from './hold.js';
import { CourseGroupsRefused } from './refused.js';

/** Which people go into which group. */
export interface Placed {
  groupId: string;
  personIds: readonly string[];
}

/**
 * Holds the enrollments of these people, or refuses all when one of them is not in the course. A
 * removal at the same moment was first and is seen, or waits, and then takes them out again.
 */
async function holdPeople({ tx, actor, courseId }: HeldCourse, ids: string[]): Promise<void> {
  const held = await rowsOf<{ id: string }>(
    tx,
    sql`select e.user_id as id from enrolments e
      where e.course_id = ${courseId} and e.organisation_id = ${actor.organisationId}
        and e.removed_at is null and e.user_id = any (${listOf(ids)})
      order by e.user_id for share`,
  );
  if (held.length !== ids.length) {
    throw new CourseGroupsRefused('people_gone');
  }
}

/** Puts people in groups of the held course. Answers how many were not in theirs before. */
export async function putIn(held: HeldCourse, placed: readonly Placed[]): Promise<number> {
  const given = placed.flatMap(({ groupId, personIds }) =>
    personIds.map((personId) => ({ group: groupId, person: personId.toLowerCase() })),
  );
  if (given.length === 0) {
    return 0;
  }
  await holdPeople(held, [...new Set(given.map(({ person }) => person))]);
  const { tx, actor, courseId } = held;
  const written = await rowsOf(
    tx,
    sql`insert into course_group_members (group_id, user_id, course_id, organisation_id)
      select given."group", given.person, ${courseId}::uuid, ${actor.organisationId}::uuid
      from jsonb_to_recordset(${JSON.stringify(given)}::jsonb) as given ("group" uuid, person uuid)
      on conflict do nothing
      returning user_id`,
  );
  return written.length;
}

/** Takes people out of one group. Who was not in it is passed over. */
export async function takeOut(
  { tx, courseId }: HeldCourse,
  { groupId, personIds }: Placed,
): Promise<number> {
  const gone = await rowsOf(
    tx,
    sql`delete from course_group_members m
      where m.group_id = ${groupId} and m.course_id = ${courseId}
        and m.user_id = any (${listOf([...personIds])})
      returning m.user_id`,
  );
  return gone.length;
}
