import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../../courses/raw.js';
import { type Database } from '../../sign-in.js';

// What the fill does not make by itself, and a count could get wrong.
const MADE: readonly SQL[] = [
  // Course attempts started again, some done and some not.
  sql`insert into attempts (organisation_id, enrolment_id, number, completed_at)
    select organisation_id, enrolment_id, 50 + nth, case when nth = 1 then now() end
    from attempts, generate_series(1, 2) nth
    where item_id is null and get_byte(uuid_send(enrolment_id), 0) < 40`,
  // Rounds before a renewal: what was done then, and not yet or not at all in the round that runs.
  sql`insert into attempts (organisation_id, enrolment_id, number, past_item_id, completed_at)
    select organisation_id, enrolment_id, -number, item_id, now()
    from attempts where get_byte(uuid_send(enrolment_id), 1) < 60`,
  sql`delete from attempts where item_id is not null and get_byte(uuid_send(enrolment_id), 1) < 20`,
  // A lesson taken out of each course that has modules, with the attempts at it kept.
  sql`update course_items set removed_at = now(), module_id = null
    where id in (select distinct on (course_id) id from course_items order by course_id, id)`,
  // Done, then taken away, in a course of a path: it still counts on the path.
  sql`update enrolments set removed_at = now() where completed_at is not null
    and course_id in (select course_id from learning_path_courses)
    and get_byte(uuid_send(id), 0) < 30`,
  sql`update users set status = 'deactivated', deactivated_at = now()
    where get_byte(uuid_send(id), 0) < 20
    and id in (select user_id from learning_path_learners)`,
  // A path none of whose courses is published, and a path without any.
  sql`update courses set published = false where id in (select course_id from learning_path_courses
    where path_id = (select min(id::text)::uuid from learning_paths))`,
  sql`delete from learning_path_courses
    where path_id = (select max(id::text)::uuid from learning_paths)`,
  // A deleted course people had begun.
  sql`update courses set published = false, deleted_at = now() where id = (select c.id from courses c
    join enrolments e on e.course_id = c.id
    where c.id not in (select course_id from learning_path_courses) group by 1
    order by count(*) desc, 1 limit 1 offset 1)`,
];

// How many there are of each: the comparison shows nothing about a corner that is not there.
const FOUND = {
  'a course begun again': sql`select count(*) from (select 1 from attempts where item_id is null
    group by enrolment_id having count(*) > 1) r`,
  'a lesson done only before a renewal': sql`select count(*) from attempts p
    where p.past_item_id is not null and not exists (select 1 from attempts a
      where a.enrolment_id = p.enrolment_id and a.item_id = p.past_item_id)`,
  'a lesson done before a renewal and begun again': sql`select count(*) from attempts p
    join attempts a on a.enrolment_id = p.enrolment_id and a.item_id = p.past_item_id
    where a.completed_at is null`,
  'attempts at a lesson taken out': sql`select count(*) from attempts a
    join course_items i on i.id = a.item_id and i.removed_at is not null`,
  'done on a path and taken away': sql`select count(*) from enrolments e
    join learning_path_learners l on l.user_id = e.user_id
    join learning_path_courses c on c.path_id = l.path_id and c.course_id = e.course_id
    where e.completed_at is not null and e.removed_at is not null`,
  'learners on a path without published courses': sql`select count(*) from learning_path_learners l
    where not exists (select 1 from learning_path_courses pc
      join courses c on c.id = pc.course_id and c.published where pc.path_id = l.path_id)`,
  'deactivated people on a path': sql`select count(*) from learning_path_learners l
    join users u on u.id = l.user_id and u.status = 'deactivated'`,
  'attempts at a deleted course': sql`select count(*) from attempts a
    join enrolments e on e.id = a.enrolment_id
    join courses c on c.id = e.course_id and c.deleted_at is not null`,
} as const;

export type Corner = keyof typeof FOUND;
export const CORNERS = Object.keys(FOUND) as Corner[];

export async function addCorners(db: Database): Promise<void> {
  for (const statement of MADE) {
    await db.execute(statement);
  }
}

export async function countOf(db: Database, corner: Corner): Promise<number> {
  const [found] = await rowsOf<{ rows: number }>(db, sql`select (${FOUND[corner]})::int as "rows"`);
  return found.rows;
}
