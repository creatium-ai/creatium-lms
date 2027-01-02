import { sql } from 'drizzle-orm';
import { isHeldOpen, openOrganisation } from '../company-access.js';
import { stillOpen } from '../courses/access.js';
import { notDeletedIn } from '../courses/not-deleted.js';
import { rowsOf } from '../courses/raw.js';
import type { Database } from '../sign-in.js';

export const active = sql`u.status='active' and u.scim_deleted_at is null`;
const chosen = sql`exists (select 1 from notification_people p where p.notification_id=n.id
and p.organisation_id=n.organisation_id and p.user_id=u.id)`;
const due = sql`sent_at is null and send_at <= now()`;
export const member = sql`exists (select 1 from org_unit_members m
  join org_units t on t.id=m.org_unit_id and t.organisation_id=m.organisation_id and t.kind='team'
  where m.organisation_id=n.organisation_id and m.org_unit_id=n.team_id and m.user_id=u.id)`;
export const enrolled = sql`exists (select 1 from enrolments e
  join courses c on c.id=e.course_id and c.organisation_id=e.organisation_id
  where e.organisation_id=n.organisation_id and e.course_id=n.audience_course_id
    and e.user_id=u.id and e.removed_at is null and ${stillOpen()} and ${notDeletedIn('c')})`;

// Claim and deliver in one statement, including when the audience is empty.
async function deliver(db: Database, organisationId: string, ids: string[]) {
  const [result] = await rowsOf<{ count: number }>(
    db,
    sql`
    with due as (
      select id,organisation_id from notifications
      where ${due} and organisation_id=${organisationId} and id in ${ids}
      order by send_at,id for no key update skip locked
    ), claimed as (
      update notifications n set sent_at=now() from due
      where n.id=due.id and n.organisation_id=due.organisation_id and n.sent_at is null
      returning n.*
    ), delivered as (
      insert into notification_receipts (organisation_id,notification_id,user_id,sent_at)
      select n.organisation_id,n.id,u.id,n.sent_at from claimed n
      join users u on u.organisation_id=n.organisation_id
      where ${active} and (
        n.audience='everyone' or (n.audience='team' and ${member})
        or (n.audience in ('group','people') and ${chosen}) or (n.audience='course' and ${enrolled}))
    )
    select count(*)::int as count from claimed`,
  );
  return result.count;
}

export const sendIfDue = (db: Database, organisationId: string, id: string) =>
  deliver(db, organisationId, [id]);

const AT_ONCE = 10;
const COMPANIES = 100;

// Each company has its own share, so one that keeps failing cannot hold up the others.
const waiting = (db: Database) =>
  rowsOf<{ organisationId: string; ids: string[] }>(
    db,
    sql`select organisation_id as "organisationId", array_agg(id) as ids from (
      select id,organisation_id,send_at,
        row_number() over (partition by organisation_id order by send_at,id) as place
      from notifications
      where ${due} and ${openOrganisation(sql`notifications.organisation_id`)}
    ) batch where place <= ${AT_ONCE}
    group by organisation_id order by min(send_at) limit ${COMPANIES}`,
  );

const rethrow = (error: unknown): void => {
  throw error;
};

/** Answers how many went out. A company that fails is reported, and the next one still has its turn. */
export async function sendDueNotifications(db: Database, onFailure = rethrow) {
  let sent = 0;
  for (const { organisationId, ids } of await waiting(db)) {
    try {
      // A move must wait for this company's receipts only.
      sent += await db.transaction(async (tx) =>
        (await isHeldOpen(tx, organisationId)) ? deliver(tx, organisationId, ids) : 0,
      );
    } catch (error) {
      onFailure(error);
    }
  }
  return sent;
}
