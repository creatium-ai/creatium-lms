import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsIn } from './launches.js';

/** What still opens a tool. */
export interface LtiToolUse {
  /** Courses that are the tool as a whole, or have a lesson that opens it. Each counts once. */
  courses: number;
  /** Library items that are offered. One that was put away opens nothing until it is restored. */
  libraryItems: number;
}

/**
 * Who uses a tool, or undefined when nobody does. The caller holds the tool's row: whoever writes
 * a course, a lesson or a library item with it holds that row too, so none comes in meanwhile.
 */
export async function ltiToolUse(tx: Transaction, id: string): Promise<LtiToolUse | undefined> {
  const [use] = await rowsIn<LtiToolUse>(
    tx,
    sql`select
          (select count(*)::int from (
            select c.id from courses c where c.lti_tool_id = ${id}
            union
            select i.course_id from course_items i
            where i.lti_tool_id = ${id} and i.removed_at is null) used) as "courses",
          (select count(*)::int from library_items l
            where l.lti_tool_id = ${id} and l.archived_at is null) as "libraryItems"`,
  );
  return use.courses + use.libraryItems > 0 ? use : undefined;
}
