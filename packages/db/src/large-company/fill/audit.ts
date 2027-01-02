import { sql } from 'drizzle-orm';
import { type Section } from './section.js';
import { idOf, pick, whole } from './values.js';

// The authors and admins who hold a role over the whole company.
const FIRST_ACTORS = 45;

/** Who gave each course, and each later change of a person. */
const events: Section = {
  name: 'audit events',
  write: ({ company, org }) => sql`
    insert into audit_events (organisation_id, actor_id, action, target_type, target_id, details,
      created_at)
    select ${org}, ${idOf(company, 'person', pick('actor', sql`done.target || '.' || done.at`, FIRST_ACTORS))},
      done.action, 'person', done.target, done.details, done.at
    from (
      select 'enrolment.added' as action, user_id as target, created_at as at,
        jsonb_build_object('courseId', course_id) as details
      from enrolments where organisation_id = ${org}
      union all
      select 'enrolment.removed', user_id, removed_at, jsonb_build_object('courseId', course_id)
      from enrolments where organisation_id = ${org} and removed_at is not null
      union all
      select 'person.updated', id, created_at + nth * interval '1 hour', '{"changed": ["displayName"]}'
      from users cross join generate_series(1, ${whole(3)}) nth where organisation_id = ${org}) done
    order by done.at`,
};

export const AUDIT: readonly Section[] = [events];
