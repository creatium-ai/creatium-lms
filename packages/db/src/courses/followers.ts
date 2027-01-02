import { sql } from 'drizzle-orm';
import { type Database } from '../sign-in.js';

/**
 * Before an enrolment in a course that gives another one to whoever is in it: the trigger that does
 * so asks for the lock of the rules, and an apply that holds it may want the same enrolment.
 * Without such a rule nothing is locked.
 */
export const lockFollowers = (
  db: Database,
  { organisationId, courseId }: { organisationId: string; courseId: string },
) =>
  db.execute(sql`select enrolment_rules_lock(${organisationId}) where exists (
    select 1 from enrolment_rules r where r.after_course_id = ${courseId} and r.on_enrolled)`);
