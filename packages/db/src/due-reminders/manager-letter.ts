import { sql } from 'drizzle-orm';
import { soonestDuesOf } from '../courses/due.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { readForEmail, type TakenEmail } from '../mail-queue/index.js';
import { type Database } from '../sign-in.js';
import { personInScope, type UnitScope } from '../unit-scope.js';
import { dayOf, TODAY } from './days.js';
import { type DueLetter } from './letter.js';
import { TEAM_LATE } from './settings.js';
import { MANAGERS_ON, TEAM_MANAGER, wantsWeekly, weeklyKey } from './weekly.js';

const PEOPLE_SHOWN = 20;
/** Of each person. Somebody new can be late with a hundred, and the email would be cut off. */
const COURSES_SHOWN = 5;

interface LatePerson {
  name: string | null;
  /** The first five late courses, starting with the one furthest behind. */
  courses: { title: string; daysLate: number }[];
  moreCourses: number;
}

export interface ManagerLetter extends Pick<DueLetter, 'to' | 'name' | 'company'> {
  total: number;
  /** The first twenty people, starting with the one furthest behind. */
  people: LatePerson[];
}

interface Manager {
  email: string;
  name: string | null;
  companyName: string;
  slug: string | null;
  units: string[];
}

/** Only this week's claim, and only units where this person still holds the manager role. */
const recipient = (db: Database, { claim, organisationId, userId }: TakenEmail) =>
  rowsOf<Manager>(
    db,
    sql`select m.email, m.display_name as name, o.name as "companyName", o.slug,
        array_agg(distinct r.org_unit_id::text) as units
      from mail_queue q
      join users m on m.id = q.user_id
      join organisations o on o.id = q.organisation_id and o.closed_at is null
      join due_reminder_settings s on s.organisation_id = o.id and ${MANAGERS_ON}
      join role_assignments r on r.user_id = m.id and ${TEAM_MANAGER} and ${wantsWeekly()}
      where q.claim = ${claim} and q.state = 'sending' and q.kind = ${TEAM_LATE}
        and q.organisation_id = ${organisationId} and q.user_id = ${userId}
        and q.key = ${weeklyKey(sql`q.user_id`)}
      group by m.id, o.id`,
  );

/** Counts people, and the courses of each, before the limits. Titles only of those people. */
const latePeople = (db: Database, scope: UnitScope, manager: string) =>
  rowsOf<LatePerson & { total: number }>(
    db,
    sql`with members as materialized (
        select u.id from users u
        where u.organisation_id = ${scope.organisationId} and u.status <> 'deactivated'
          and u.id <> ${manager} and ${personInScope(scope, sql`u.id`)}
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

export function readManagerLetter(
  db: Database,
  taken: TakenEmail,
): Promise<ManagerLetter | undefined> {
  return readForEmail(db, taken, async (tx) => {
    const [manager] = await recipient(tx, taken);
    if (!manager) {
      return undefined;
    }
    const { email, name, companyName, slug, units } = manager;
    const scope = { organisationId: taken.organisationId, units };
    const rows = await latePeople(tx, scope, taken.userId);
    if (!rows.length) {
      return undefined;
    }
    const people = rows.map(({ total: _total, ...person }) => person);
    return { to: email, name, company: { name: companyName, slug }, total: rows[0].total, people };
  });
}
