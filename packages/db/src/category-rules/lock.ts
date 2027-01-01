import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';

interface CourseOf {
  organisationId: string;
  id: string;
}

// A course that is published in a category, or moves to another one, gets the rules of it from a
// trigger. That takes the lock of the rules, which comes before any course, as in `holdForItems`.

/** Before a course is published that is filed under a category. */
export const lockBeforePublishing = (tx: Transaction, { organisationId, id }: CourseOf) =>
  tx.execute(sql`select enrolment_rules_lock(organisation_id) from courses
    where id = ${id} and organisation_id = ${organisationId}
      and not published and category is not null`);

/** Before a course is filed under another category than it has. */
export const lockBeforeMove = (
  tx: Transaction,
  { organisationId, id }: CourseOf,
  category: string | null,
) =>
  tx.execute(sql`select enrolment_rules_lock(organisation_id) from courses
    where id = ${id} and organisation_id = ${organisationId}
      and lower(category) is distinct from lower(${category}::text)`);
