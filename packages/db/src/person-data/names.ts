import { sql, type SQL } from 'drizzle-orm';

const UUID = '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';

export const courseTitle = (id: SQL): SQL =>
  sql`(select c.title from courses c where c.id = ${id})`;
export const itemTitle = (id: SQL): SQL =>
  sql`(select i.title from course_items i where i.id = ${id})`;
export const pathTitle = (id: SQL): SQL =>
  sql`(select p.title from learning_paths p where p.id = ${id})`;
export const teamName = (id: SQL): SQL => sql`(select u.name from org_units u where u.id = ${id})`;
export const groupName = (id: SQL): SQL => sql`(select g.name from groups g where g.id = ${id})`;
export const toolName = (id: SQL): SQL => sql`(select t.name from lti_tools t where t.id = ${id})`;

/** What a log record names by its id: its name today, or the one its deletion kept. */
export function namedInLog(detail: string, type: string, nameOf: (id: SQL) => SQL): SQL {
  const said = sql`(audit_events.details ->> ${detail}::text)`;
  // Only an id is taken for one: a cast of anything else would end the whole read.
  const id = sql`(case when ${said} ~ ${UUID}::text then ${said}::uuid end)`;
  return sql`coalesce(${nameOf(id)}, (select d.details ->> 'name' from audit_events d
    where d.organisation_id = audit_events.organisation_id and d.target_type = ${type}::text
      and d.target_id = ${id} and d.action = ${type}::text || '.deleted' limit 1))`;
}
