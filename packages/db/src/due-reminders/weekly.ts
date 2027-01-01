import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { isMuted } from '../notices/muted.js';
import { mappingSource } from '../sign-in-groups.js';
import { peopleByUnit } from '../unit-scope.js';
import { finishedLastWeek } from './finished.js';
import { MONDAY } from './days.js';
import { TEAM_FINISHED, TEAM_LATE } from './settings.js';

/** The two weekly emails to managers, each with the column that says since when it is on. */
const SINCE = {
  [TEAM_LATE]: sql`s.managers_since`,
  [TEAM_FINISHED]: sql`s.completions_since`,
} as const;
export type WeeklyKind = keyof typeof SINCE;

export const weeklyOn = (kind: WeeklyKind): SQL =>
  sql`(s.enabled and ${SINCE[kind]} is not null and ${SINCE[kind]} <= ${MONDAY})`;
// A Sunday restore sets the start of the next look to exactly Monday midnight.
export const firstLook = (kind: WeeklyKind): SQL =>
  sql`(${weeklyOn(kind)} and s.looked_at <= ${MONDAY})`;
// Nothing tells the LMS that somebody left a sign-in group before they sign in again. A day, as for an
// AI assistant, would leave out nearly everybody: this is sent once a week, as Monday begins.
const GROUP_SIGN_IN_HOURS = 7 * 24;

/** Whether a role counts for an email to who holds it. */
export const countsForEmail = (source: SQLWrapper, signedInAt: SQLWrapper): SQL =>
  sql`(${source} not like ${mappingSource('%')}
    or ${signedInAt} > now() - make_interval(hours => ${GROUP_SIGN_IN_HOURS}))`;

export const TEAM_MANAGER = sql`r.role = 'manager' and r.org_unit_id is not null and m.status = 'active'
  and ${countsForEmail(sql`r.source`, sql`r.signed_in_at`)}`;

/** Nobody who turned this weekly email off for themselves. */
export const wantsWeekly = (kind: WeeklyKind): SQL =>
  sql`not ${isMuted(
    { organisationId: sql`r.organisation_id`, userId: sql`r.user_id` },
    kind,
    'email',
  )}`;

export const weeklyKey = (kind: SQL, manager: SQL) =>
  sql`${kind} || ' ' || ${manager} || ' ' || to_char(${MONDAY} at time zone 'UTC', 'YYYY-MM-DD')`;

/** A retry from last week must not go into the same claim as this week's letter. */
export const dropPastWeeks = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`delete from mail_queue q where q.organisation_id = ${organisationId}
    and q.kind in (${TEAM_LATE}, ${TEAM_FINISHED}) and q.state = 'waiting'
    and q.key <> ${weeklyKey(sql`q.kind`, sql`q.user_id`)}`);

/** Each manager with somebody of `who` in a team, once. The manager does not count. */
const managersOf = (organisationId: string, kind: WeeklyKind, who: SQL) => sql`
  select distinct r.organisation_id, r.user_id, ${kind}::text, null::uuid,
    ${weeklyKey(sql`${kind}::text`, sql`r.user_id`)}
  from role_assignments r
  join users m on m.id = r.user_id
  join ${peopleByUnit(organisationId)} p on p.ancestor_id = r.org_unit_id
  join (${who}) who on who.user_id = p.user_id
  where r.organisation_id = ${organisationId} and ${TEAM_MANAGER} and p.user_id <> r.user_id
    and ${wantsWeekly(kind)}`;

/** Use the dates already found for the learners. A manager needs only one late person, once. */
export const managerReminders = (organisationId: string) =>
  managersOf(
    organisationId,
    TEAM_LATE,
    sql`select distinct user_id from due where due.earliest < now()`,
  );

/** Adds the emails about who finished a course last week. Gives how many. */
export async function addFinished(tx: Transaction, organisationId: string): Promise<number> {
  // Somebody deactivated appears in no letter, so nobody gets an email about them alone.
  const who = sql`select f.user_id from ${finishedLastWeek(organisationId)} f
    join users u on u.id = f.user_id and u.status <> 'deactivated'`;
  const added = await rowsOf<{ id: string }>(
    tx,
    sql`insert into mail_queue (organisation_id, user_id, kind, course_id, key)
      ${managersOf(organisationId, TEAM_FINISHED, who)}
      on conflict (organisation_id, key) do nothing returning id::text as "id"`,
  );
  return added.length;
}
