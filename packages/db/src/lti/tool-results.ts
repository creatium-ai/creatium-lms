import { sql } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { rowsIn } from './launches.js';

/**
 * The tools of the organisation that sent it a finished result, by id. Where one finished, more can
 * be expected to: a tool says nowhere that it sends results at all.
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
              and r.activity_progress = 'Completed')`,
  );
  return new Set(rows.map(({ id }) => id));
}
