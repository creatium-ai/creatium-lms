import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/** What the people who take its lessons see of an add-on. */
export interface SeenAddon {
  name: string;
  maker: string;
}

/** The add-on a lesson opens, for a read of lessons. Null when its tool is none. */
export const seenAddon = (toolId: SQLWrapper | string): SQL<SeenAddon | null> => sql`(
  select json_build_object('name', t.name, 'maker', a.maker)
  from lti_addons a join lti_tools t on t.id = a.tool_id where a.tool_id = ${toolId})`;

/** The same of one course, in the shape it has there. */
export async function addonPart(
  tx: Transaction,
  toolId: string | null,
): Promise<{ addon?: SeenAddon }> {
  const [row] = toolId
    ? await rowsOf<{ addon: SeenAddon | null }>(tx, sql`select ${seenAddon(toolId)} as "addon"`)
    : [];
  return row?.addon ? { addon: row.addon } : {};
}
