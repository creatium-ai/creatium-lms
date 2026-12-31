import { sql } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import { hasText } from '../search-text.js';
import type { Database } from '../sign-in.js';
import { active } from './send.js';

interface Filter {
  teamId?: string;
  courseId?: string;
  progress?: 'not_started' | 'started' | 'finished';
  search?: string;
  limit: number;
}
interface Position {
  sort: string;
  id: string;
}
interface Person extends Position {
  total: number;
  name: string;
  email: string;
  team: string | null;
}

const teams = sql`from org_unit_members m join org_units t
 on t.id=m.org_unit_id and t.organisation_id=m.organisation_id
 where m.organisation_id=u.organisation_id and m.user_id=u.id and t.kind='team'`;
const order = sql`left(lower(coalesce(u.display_name,u.email)),240)`;
const empty = sql``;
function enrolled({ courseId, progress }: Filter) {
  if (!courseId) {
    return empty;
  }
  const stage = progress
    ? sql`and case when e.completed_at is not null then 'finished'
 when exists(select 1 from attempts a where a.enrolment_id=e.id and a.item_id is null)
 then 'started' else 'not_started' end=${progress}`
    : empty;
  return sql`and exists(select 1 from enrolments e where e.user_id=u.id
 and e.organisation_id=u.organisation_id and e.course_id=${courseId}
 and e.removed_at is null and ${stillOpen()} ${stage})`;
}

async function available(db: Database, org: string, { courseId, teamId }: Filter) {
  if (courseId) {
    const rows = await rowsOf(
      db,
      sql`select id from courses c where id=${courseId}
 and organisation_id=${org} and ${notDeletedIn('c')}`,
    );
    if (!rows.length) {
      return false;
    }
  }
  if (!teamId) {
    return true;
  }
  const rows = await rowsOf(
    db,
    sql`select id from org_units where id=${teamId}
 and organisation_id=${org} and kind='team'`,
  );
  return !!rows.length;
}

export async function listNotificationPeople(
  db: Database,
  org: string,
  filter: Filter,
  after?: Position,
) {
  if (!(await available(db, org, filter))) {
    return;
  }
  const { teamId, search, limit } = filter;
  const matching = search
    ? sql`and (${hasText(sql`u.display_name`, search)} or ${hasText(sql`u.email`, search)})`
    : empty;
  const team = teamId ? sql`and t.id=${teamId}` : empty;
  const more = after ? sql`where (u.sort,u.id)>(${after.sort},${after.id}::uuid)` : empty;
  return rowsOf<Person>(
    db,
    sql`
 select u.id,u.email,u.name,u.sort,u.total,(select min(t.name) ${teams} ${team}) as team
 from (
   select u.id,u.organisation_id,u.email,coalesce(u.display_name,u.email) as name,
     ${order} as sort,count(*) over ()::int as total
   from users u where u.organisation_id=${org} and ${active} ${matching} ${enrolled(filter)}
   ${teamId ? sql`and exists(select 1 ${teams} ${team})` : empty}
 ) u ${more} order by u.sort,u.id limit ${limit + 1}`,
  );
}
