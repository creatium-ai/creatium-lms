import { sql, type SQL } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import type { Database } from '../sign-in.js';

const waiting = (at: SQL) => sql`r.pushed_at is null and r.opened_at is null
  and r.sent_at > ${at} - interval '24 hours' and r.sent_at <= ${at}`;
const rested = (at: SQL) => sql`not exists (select 1 from notification_receipts last_push
  where last_push.user_id=r.user_id and last_push.organisation_id=r.organisation_id
  and last_push.pushed_at > ${at} - interval '20 minutes')`;
const awake = (at: SQL) => sql`d.organisation_id=r.organisation_id and d.user_id=r.user_id
  and extract(hour from ${at} at time zone d.time_zone) between 9 and 22`;

async function lockOwners(db: Database, at: SQL) {
  return rowsOf<{ id: string }>(
    db,
    sql`
    select u.id from users u join organisations o on o.id=u.organisation_id
    join (
      select r.user_id, r.organisation_id, min(r.sent_at) as oldest
      from notification_receipts r
      where ${waiting(at)} and ${rested(at)}
        and exists (select 1 from push_devices d where ${awake(at)})
      group by r.user_id,r.organisation_id
    ) pending on pending.user_id=u.id and pending.organisation_id=o.id
    where u.status='active' and u.scim_deleted_at is null and o.closed_at is null
    order by pending.oldest,u.id limit 40
    for no key update of u skip locked for share of o skip locked`,
  );
}

export interface PhoneAlert {
  deviceId: string;
  title: string;
  count: number;
}

// A fresh statement after locking also sees claims that committed during the first read.
export async function claimPhoneAlerts(db: Database, now?: Date) {
  const at = now ? sql`${now.toISOString()}::timestamptz` : sql`now()`;
  return db.transaction(async (tx) => {
    const owners = await lockOwners(tx, at);
    if (!owners.length) {
      return [];
    }
    return rowsOf<PhoneAlert>(
      tx,
      sql`
      with claimed as (
        update notification_receipts r set pushed_at=${at}
        where r.user_id in ${owners.map((owner) => owner.id)}
          and ${waiting(at)} and ${rested(at)}
          and exists (select 1 from push_devices d where ${awake(at)})
        returning r.organisation_id,r.user_id,r.notification_id
      )
      select d.id as "deviceId", min(n.title) as title, count(*)::int as count
      from claimed r join notifications n
        on n.organisation_id=r.organisation_id and n.id=r.notification_id
      join push_devices d on ${awake(at)}
      group by d.id`,
    );
  });
}

// Look up the current registration just before sending. A refresh or transfer changes its id.
export async function currentDeviceToken(db: Database, id: string) {
  const [row] = await rowsOf<{ token: string }>(
    db,
    sql`
    select d.token from push_devices d
    join users u on u.id=d.user_id and u.organisation_id=d.organisation_id
    join organisations o on o.id=d.organisation_id
    where d.id=${id} and u.status='active' and u.scim_deleted_at is null and o.closed_at is null`,
  );
  return row?.token;
}
