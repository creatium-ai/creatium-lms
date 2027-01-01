import { sql, type SQL } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { active } from '../notifications/send.js';
import { type Me } from './names.js';

/**
 * Who may write to whom. Every statement names the other person `u`, a row of `users`, and it is
 * asked again for each message: who leaves a course or a team can no longer be written to.
 */

/** The roles that may change courses. Passed in, so this package keeps no list of roles. */
export type CourseRoles = readonly string[];

/** `person` has the course now, and it is open to learners. */
export const hasCourse = (organisationId: string, person: SQL, course: SQL): SQL =>
  sql`exists (select 1 from enrolments e
    join courses c on c.id = e.course_id and c.organisation_id = e.organisation_id
    where e.organisation_id = ${organisationId} and e.course_id = ${course} and e.user_id = ${person}
      and e.removed_at is null and ${stillOpen()} and c.published and ${notDeletedIn('c')})`;

/**
 * `person` runs the course: they may change courses, and the log says they changed this one. The
 * LMS has no other record of who is behind a course.
 */
export const runsCourse = (
  organisationId: string,
  person: SQL,
  { course, roles }: { course: SQL; roles: CourseRoles },
): SQL =>
  sql`(exists (select 1 from role_assignments a
      where a.organisation_id = ${organisationId} and a.user_id = ${person}
        and a.org_unit_id is null and a.role in ${roles})
    and exists (select 1 from audit_events v
      where v.organisation_id = ${organisationId} and v.target_type = 'course'
        and v.target_id = ${course} and v.actor_type = 'person' and v.actor_id = ${person}))`;

/** `manager` manages a team, or a division above it, that `member` is in. */
export const manages = (organisationId: string, manager: SQL, member: SQL): SQL =>
  sql`exists (select 1 from role_assignments a
    join org_unit_ancestors up
      on up.ancestor_id = a.org_unit_id and up.organisation_id = a.organisation_id
    join org_unit_members b
      on b.org_unit_id = up.descendant_id and b.organisation_id = a.organisation_id
    where a.organisation_id = ${organisationId} and a.role = 'manager' and a.user_id = ${manager}
      and b.user_id = ${member})`;

const mine = (id: string): SQL => sql`${id}::uuid`;
const other = sql`u.id`;

/** A course both have, or that one has and the other runs. */
const byCourse = ({ organisationId, id }: Me, roles: CourseRoles): SQL => {
  const given = { course: sql`k.course_id`, roles };
  const learns = (person: SQL) => hasCourse(organisationId, person, given.course);
  const of = (person: SQL) => sql`select 1 from enrolments k
    where k.organisation_id = ${organisationId} and k.user_id = ${person} and ${learns(person)}`;
  return sql`(exists (${of(mine(id))}
      and (${learns(other)} or ${runsCourse(organisationId, other, given)}))
    or exists (${of(other)} and ${runsCourse(organisationId, mine(id), given)}))`;
};

const optedOut = (person: SQL): SQL =>
  sql`exists (select 1 from message_opt_outs o where o.user_id = ${person})`;

const blocked = ({ organisationId, id }: Me): SQL =>
  sql`exists (select 1 from message_conversations m where m.organisation_id = ${organisationId}
    and m.first_user_id = least(${mine(id)}, ${other})
    and m.second_user_id = greatest(${mine(id)}, ${other})
    and (m.first_blocked_at is not null or m.second_blocked_at is not null))`;

/** `u` is somebody else of my company who can get messages from me, whatever we share. */
export const canGetFrom = (me: Me): SQL =>
  sql`(u.organisation_id = ${me.organisationId} and u.id <> ${me.id} and ${active}
    and exists (select 1 from message_settings s
      where s.organisation_id = ${me.organisationId} and s.enabled)
    and not ${optedOut(other)} and not ${optedOut(mine(me.id))} and not ${blocked(me)})`;

/** Whether I may write to `u` now. */
export const mayWriteTo = (me: Me, roles: CourseRoles): SQL =>
  sql`(${canGetFrom(me)} and (${manages(me.organisationId, mine(me.id), other)}
    or ${manages(me.organisationId, other, mine(me.id))} or ${byCourse(me, roles)}))`;
