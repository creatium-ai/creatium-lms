import { sql, type SQL } from 'drizzle-orm';
import { notDeletedIn } from '../courses/not-deleted.js';
import { type Database } from '../sign-in.js';
import { rowsIn } from './launches.js';

/**
 * The score columns whose course or lesson still opens their tool, each with what it is of. One of
 * a whole course has no `item_id`. Those of a deleted course, or of a lesson that was taken out, are
 * not here.
 */
export const LIVE_LINE_ITEMS: SQL = sql`(
  select li.id, li.tool_id, li.organisation_id, li.score_maximum, li.created_at,
    c.id as course_id, null::uuid as item_id, c.title as label
  from lti_line_items li
  join courses c on c.id = li.course_id and c.lti_tool_id = li.tool_id and ${notDeletedIn('c')}
  union all
  select li.id, li.tool_id, li.organisation_id, li.score_maximum, li.created_at,
    i.course_id, i.id, i.title
  from lti_line_items li
  join course_items i on i.id = li.item_id and i.lti_tool_id = li.tool_id and i.removed_at is null
  join courses c on c.id = i.course_id and ${notDeletedIn('c')}
)`;

/** The token's tool and organisation: every read and write here is held to them. */
export interface ToolScope {
  toolId: string;
  organisationId: string;
}

export interface LineItemRow {
  id: string;
  courseId: string;
  /** What a tool opens it from: the lesson, or the course that is the tool as a whole. */
  resourceLinkId: string;
  label: string;
  scoreMaximum: number;
}

const RESOURCE = sql`coalesce(li.item_id, li.course_id)`;
const isWanted = (column: SQL, id: string | undefined): SQL =>
  id === undefined ? sql`true` : sql`${column}::text = ${id}`;

const LINE_ITEM_COLUMNS = sql`li.id::text as "id", li.course_id::text as "courseId",
  ${RESOURCE}::text as "resourceLinkId",
  li.label as "label", li.score_maximum::float8 as "scoreMaximum"`;

const ownLineItems = (scope: ToolScope, where: SQL) => sql`
  select ${LINE_ITEM_COLUMNS} from ${LIVE_LINE_ITEMS} li
  where li.tool_id = ${scope.toolId} and li.organisation_id = ${scope.organisationId} and ${where}`;

/** The tool's line items: all, those of one course (the context), or of one thing it opens. */
export function listLtiLineItems(
  db: Database,
  scope: ToolScope,
  filter: { contextId?: string; resourceLinkId?: string; limit: number },
): Promise<LineItemRow[]> {
  const { contextId, resourceLinkId, limit } = filter;
  const where = sql`${isWanted(sql`li.course_id`, contextId)} and ${isWanted(RESOURCE, resourceLinkId)}`;
  return rowsIn<LineItemRow>(
    db,
    sql`${ownLineItems(scope, where)} order by li.created_at, li.id limit ${limit}`,
  );
}

export async function findLtiLineItem(
  db: Database,
  scope: ToolScope,
  lineItemId: string,
): Promise<LineItemRow | undefined> {
  const [row] = await rowsIn<LineItemRow>(db, ownLineItems(scope, sql`li.id = ${lineItemId}`));
  return row;
}
