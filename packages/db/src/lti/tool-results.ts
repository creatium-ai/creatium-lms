import { sql, type SQL } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { rowsIn } from './launches.js';

/**
 * Whether the tool sent a finished result `r` for its column `li`. Only the latest score is kept,
 * so work that goes on after it hides that; the attempt still says when it was finished. It does not
 * say by which tool: where another one sent something for the same attempt, it proves nothing.
 */
const HAS_FINISHED: SQL = sql`(r.activity_progress = 'Completed' or exists (
  select 1 from attempts a
  where a.id = r.attempt_id and a.completed_at between li.created_at and r.updated_at
    and not exists (
      select 1 from lti_results o where o.attempt_id = a.id and o.line_item_id <> li.id)))`;

/**
 * The tools of the organisation that ever sent it a finished result, by id. Where one finished,
 * more can be expected to: a tool says nowhere that it sends results at all.
 */
export async function toolsWithResults(db: Database, organisationId: string): Promise<Set<string>> {
  const rows = await rowsIn<{ id: string }>(
    db,
    sql`select t.id::text as "id" from lti_tools t
        where t.organisation_id = ${organisationId} and t.removed_at is null
          and exists (
            select 1 from lti_line_items li
            join lti_results r on r.line_item_id = li.id
            where li.tool_id = t.id and li.organisation_id = t.organisation_id
              and ${HAS_FINISHED})`,
  );
  return new Set(rows.map(({ id }) => id));
}
