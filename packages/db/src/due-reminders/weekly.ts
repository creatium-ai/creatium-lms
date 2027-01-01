import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { isMuted } from '../notices/muted.js';
import { mappingSource } from '../sign-in-groups.js';
import { peopleByUnit } from '../unit-scope.js';
import { TEAM_LATE } from './settings.js';

const MONDAY = sql`date_trunc('week', now(), 'UTC')`;
export const MANAGERS_ON = sql`s.enabled and s.managers_since is not null and s.managers_since <= ${MONDAY}`;
// A Sunday restore sets the start of the next look to exactly Monday midnight.
export const FIRST_LOOK = sql`${MANAGERS_ON} and s.looked_at <= ${MONDAY}`;
// Nothing tells the LMS that somebody left a sign-in group before they sign in again. A day, as for an
// AI assistant, would leave out nearly everybody: this is sent once a week, as Monday begins.
const GROUP_SIGN_IN_HOURS = 7 * 24;
export const TEAM_MANAGER = sql`r.role = 'manager' and r.org_unit_id is not null and m.status = 'active'
  and (r.source not like ${mappingSource('%')}
    or r.signed_in_at > now() - make_interval(hours => ${GROUP_SIGN_IN_HOURS}))`;

/** Nobody who turned the weekly email off for themselves. */
export const wantsWeekly = (): SQL =>
  sql`not ${isMuted(
    { organisationId: sql`r.organisation_id`, userId: sql`r.user_id` },
    TEAM_LATE,
    'email',
  )}`;

export const weeklyKey = (manager: SQL) =>
  sql`${TEAM_LATE} || ' ' || ${manager} || ' ' || to_char(${MONDAY} at time zone 'UTC', 'YYYY-MM-DD')`;

/** A retry from last week must not go into the same claim as this week's letter. */
export const dropPastWeeks = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`delete from mail_queue q where q.organisation_id = ${organisationId}
    and q.kind = ${TEAM_LATE} and q.state = 'waiting' and q.key <> ${weeklyKey(sql`q.user_id`)}`);

/** Use the dates already found for the learners. A manager needs only one late person, once. */
export const managerReminders = (organisationId: string) => sql`
  select distinct r.organisation_id, r.user_id, ${TEAM_LATE}, null::uuid, ${weeklyKey(sql`r.user_id`)}
  from role_assignments r
  join users m on m.id = r.user_id
  join ${peopleByUnit(organisationId)} p on p.ancestor_id = r.org_unit_id
  join (select distinct user_id from due where due.earliest < now()) late on late.user_id = p.user_id
  where r.organisation_id = ${organisationId} and ${TEAM_MANAGER} and p.user_id <> r.user_id
    and ${wantsWeekly()}`;
