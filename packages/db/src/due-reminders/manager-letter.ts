import { sql } from 'drizzle-orm';
import { soonestDuesOf } from '../courses/due.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { dayOf, TODAY } from './days.js';
import { TEAM_LATE } from './settings.js';
import {
  COURSES_SHOWN,
  PEOPLE_SHOWN,
  readTeamLetter,
  teamMembers,
  type TeamLetter,
} from './team-recipient.js';

interface LatePerson {
  name: string | null;
  /** The first five late courses, starting with the one furthest behind. */
  courses: { title: string; daysLate: number }[];
  moreCourses: number;
}

/** Starting with the person furthest behind. */
export type ManagerLetter = TeamLetter<LatePerson>;

/** Counts people, and the courses of each, before the limits. Titles only of those people. */
const latePeople = (db: Database, scope: UnitScope, manager: string) =>
  rowsOf<LatePerson & { total: number }>(
    db,
    sql`with members as materialized (${teamMembers(scope, manager)}
      ), late as materialized (
        select user_id, course_id, ${TODAY} - ${dayOf(sql`due.earliest`)} as days
        from ${soonestDuesOf(scope.organisationId, sql`array(select id from members)`)} due
        where due.earliest < now()
      ), people as (
        select user_id, max(days) as longest, count(*) over ()::int as total
        from late group by user_id order by longest desc, user_id limit ${PEOPLE_SHOWN}
      ), theirs as (
        select l.user_id, l.days, c.title,
          row_number() over (partition by l.user_id order by l.days desc, c.title, c.id) as place
        from people p join late l on l.user_id = p.user_id
        join courses c on c.id = l.course_id and ${notDeletedIn('c')}
      )
      select u.display_name as name, p.total,
        jsonb_agg(jsonb_build_object('title', t.title, 'daysLate', t.days) order by t.place)
          filter (where t.place <= ${COURSES_SHOWN}) as courses,
        greatest(0, count(*) - ${COURSES_SHOWN})::int as "moreCourses"
      from people p join users u on u.id = p.user_id join theirs t on t.user_id = p.user_id
      group by u.id, p.total, p.longest order by p.longest desc, u.id`,
  );

export const readManagerLetter = (
  db: Database,
  taken: TakenEmail,
): Promise<ManagerLetter | undefined> => readTeamLetter(db, TEAM_LATE, taken, latePeople);
