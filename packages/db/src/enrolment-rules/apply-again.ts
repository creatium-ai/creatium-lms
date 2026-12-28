import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/** Stands for the people whose due date by a rule of the course has begun. */
async function covered(tx: Transaction, courseId: string): Promise<string | null> {
  const [{ people }] = await rowsOf<{ people: string | null }>(
    tx,
    sql`select md5(string_agg(c.rule_id::text || c.user_id::text, ',' order by c.rule_id, c.user_id))
        as "people"
      from enrolment_rule_coverage c join enrolment_rules r on r.id = c.rule_id
      where r.course_id = ${courseId} and c.ended_at is null`,
  );
  return people;
}

/**
 * Applies the rules of a course as they stand, and gives whether that changed anybody. The apply
 * counts who got or lost the course, but not who only got a due date.
 */
export async function applyCourseAgain(
  tx: Transaction,
  organisationId: string,
  courseId: string,
): Promise<boolean> {
  const before = await covered(tx, courseId);
  const [{ moved }] = await rowsOf<{ moved: boolean }>(
    tx,
    sql`select enrolled + restored + removed > 0 as "moved"
      from enrolment_rules_apply(${organisationId}, null, ${sql.param([courseId])}::uuid[])`,
  );
  return moved || before !== (await covered(tx, courseId));
}
