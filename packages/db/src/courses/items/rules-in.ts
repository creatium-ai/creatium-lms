import { sql } from 'drizzle-orm';
import { type Database } from '../../sign-in.js';
import { rowsOf } from '../raw.js';

/** Which rules of its author a course has on any lesson or module. */
export interface RulesIn {
  /** Something opens after other lessons. */
  waits: boolean;
  /** Something opens for some people only. */
  people: boolean;
}

/**
 * Asked before the lessons of a course are read for a learner. Most courses have no such rules, and
 * it takes far longer to plan the statement with them than to run this one.
 */
export async function rulesIn(db: Database, courseId: string): Promise<RulesIn> {
  const [found] = await rowsOf<RulesIn>(
    db,
    sql`select coalesce(bool_or(part.opens_when is not null), false) as waits,
        coalesce(bool_or(part.opens_for is not null), false) as people
      from (
        select opens_when, opens_for from course_items where course_id = ${courseId}
        union all
        select opens_when, opens_for from course_modules where course_id = ${courseId}
      ) part`,
  );
  return found ?? { waits: false, people: false };
}
