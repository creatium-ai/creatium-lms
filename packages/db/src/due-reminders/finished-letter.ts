import { sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';
import { type UnitScope } from '../unit-scope.js';
import { finishedLastWeek, LAST_WEEK } from './finished.js';
import { TEAM_FINISHED } from './settings.js';
import {
  COURSES_SHOWN,
  PEOPLE_SHOWN,
  readTeamLetter,
  teamMembers,
  type TeamLetter,
} from './team-recipient.js';

interface FinishedPerson {
  name: string | null;
  /** The first five, by day. Each day is `YYYY-MM-DD`. */
  courses: { title: string; day: string }[];
  moreCourses: number;
  /** The Monday of the week it is about, as `YYYY-MM-DD`. */
  weekOf: string;
}

export type FinishedLetter = TeamLetter<FinishedPerson>;

/** Counts people, and the courses of each, before the limits. By name, as they are looked for. */
const finishedPeople = (db: Database, scope: UnitScope, manager: string) =>
  rowsOf<FinishedPerson & { total: number }>(
    db,
    sql`with members as materialized (${teamMembers(scope, manager)}
      ), finished as materialized (
        select f.* from ${finishedLastWeek(scope.organisationId)} f
        join members on members.id = f.user_id
      ), people as (
        select u.id, u.display_name as name, count(*) over ()::int as total
        from users u where u.id in (select user_id from finished)
        order by lower(u.display_name) nulls last, u.id limit ${PEOPLE_SHOWN}
      ), theirs as (
        select f.user_id, f.title, f.day, row_number() over (
          partition by f.user_id order by f.day, f.title, f.course_id) as place
        from finished f
      )
      select p.name, p.total, ${LAST_WEEK}::text as "weekOf",
        jsonb_agg(jsonb_build_object('title', t.title, 'day', t.day) order by t.place)
          filter (where t.place <= ${COURSES_SHOWN}) as courses,
        greatest(0, count(*) - ${COURSES_SHOWN})::int as "moreCourses"
      from people p join theirs t on t.user_id = p.id
      group by p.id, p.name, p.total order by lower(p.name) nulls last, p.id`,
  );

export const readFinishedLetter = (
  db: Database,
  taken: TakenEmail,
): Promise<FinishedLetter | undefined> => readTeamLetter(db, TEAM_FINISHED, taken, finishedPeople);
