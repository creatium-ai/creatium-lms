import { sql, type SQL } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import type { Database } from '../sign-in.js';

const member = sql`exists (select 1 from org_unit_members m
  where m.organisation_id=n.organisation_id and m.org_unit_id=n.team_id and m.user_id=u.id)`;
const enrolled = sql`exists (select 1 from enrolments e
  join courses c on c.id=e.course_id and c.organisation_id=e.organisation_id
  where e.organisation_id=n.organisation_id and e.course_id=n.audience_course_id
    and e.user_id=u.id and e.removed_at is null and ${stillOpen()} and ${notDeletedIn('c')})`;

// Claim and deliver in one statement, including when the audience is empty.
async function deliver(db: Database, scope: SQL, limit: number) {
  const [result] = await rowsOf<{ count: number }>(
    db,
    sql`
    with due as (
      select id,organisation_id from notifications
      where sent_at is null and send_at <= now() and ${scope}
      order by send_at,id limit ${limit} for no key update skip locked
    ), claimed as (
      update notifications n set sent_at=now() from due
      where n.id=due.id and n.organisation_id=due.organisation_id and n.sent_at is null
      returning n.*
    ), delivered as (
      insert into notification_receipts (organisation_id,notification_id,user_id,sent_at)
      select n.organisation_id,n.id,u.id,n.sent_at from claimed n
      join users u on u.organisation_id=n.organisation_id
      where u.status='active' and u.scim_deleted_at is null and (
        n.audience='everyone' or (n.audience='team' and ${member})
        or (n.audience='course' and ${enrolled}))
    )
    select count(*)::int as count from claimed`,
  );
  return result.count;
}

export const sendIfDue = (db: Database, organisationId: string, id: string) =>
  deliver(db, sql`organisation_id=${organisationId} and id=${id}`, 1);

export const sendDueNotifications = (db: Database) =>
  deliver(db, openOrganisation(sql`notifications.organisation_id`), 10);
