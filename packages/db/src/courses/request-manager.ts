import { sql, type SQL } from 'drizzle-orm';

/**
 * Who answers the request `r`: the direct manager of the person who asked, as it is now. Null when
 * the company did not choose that, and for somebody without a manager who can sign in. Then it is
 * for the people who manage enrolments.
 */
export const managerOf: SQL<string | null> = sql`(select boss.id from work_details w
  join users boss on boss.id=w.direct_manager_id and boss.organisation_id=w.organisation_id
  join organisations o on o.id=w.organisation_id
  where w.user_id=r.user_id and w.organisation_id=r.organisation_id and o.requests_to_manager
    and boss.status='active' and boss.scim_deleted_at is null)`;
