import { sql } from 'drizzle-orm';
import { type Database } from '../../sign-in.js';
import { isForThem } from '../items/for-people.js';
import { rowsOf } from '../raw.js';

/** The lessons that are not for each of these learners, by enrolment. Who has none is not in it. */
export async function lessonsNotFor(
  db: Database,
  organisationId: string,
  enrolmentIds: readonly string[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const rows = await rowsOf<{ enrolmentId: string; itemIds: string[] }>(
    db,
    sql`select e.id::text as "enrolmentId", array_agg(i.id::text) as "itemIds"
      from enrolments e join course_items i on i.course_id = e.course_id
      where e.organisation_id = ${organisationId}
        and e.id = any(${sql.param([...enrolmentIds])}::uuid[])
        and i.removed_at is null and not ${isForThem(sql`i`, sql`e`)}
      group by e.id`,
  );
  return new Map(rows.map(({ enrolmentId, itemIds }) => [enrolmentId, new Set(itemIds)]));
}
