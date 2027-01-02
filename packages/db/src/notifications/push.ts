import { sql, type SQL } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { isMuted } from '../notices/muted.js';
import type { Database } from '../sign-in.js';

const recent = (at: SQL) => sql`r.sent_at > ${at} - interval '24 hours' and r.sent_at <= ${at}`;
const waiting = (at: SQL) => sql`r.pushed_at is null and r.opened_at is null and ${recent(at)}`;
const rested = (at: SQL) => sql`not exists (select 1 from notification_receipts last_push
  where last_push.user_id=r.user_id and last_push.organisation_id=r.organisation_id
  and last_push.pushed_at > ${at} - interval '20 minutes')`;
const MUTED = isMuted(
  { organisationId: sql`d.organisation_id`, userId: sql`d.user_id` },
  'message',
  'phone',
);
/** A phone that may ring now: its owner is awake, and wants alerts. */
const awake = (at: SQL) => sql`d.organisation_id=r.organisation_id and d.user_id=r.user_id
  and extract(hour from ${at} at time zone d.time_zone) between 9 and 22
  and not ${MUTED}`;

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
  userId: string;
  organisationId: string;
  pushedAt: string;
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
        returning r.organisation_id,r.user_id,r.pushed_at
      )
      select d.id as "deviceId", d.user_id as "userId", d.organisation_id as "organisationId",
        ${timeText(sql`r.pushed_at`)} as "pushedAt", count(*)::int as count
      from claimed r join push_devices d on ${awake(at)}
      group by d.id,r.pushed_at`,
    );
  });
}

interface Delivery {
  token: string;
  seenAt: string;
  count: number;
}

export async function currentPhoneAlert(db: Database, alert: PhoneAlert, now?: Date) {
  const at = now ? sql`${now.toISOString()}::timestamptz` : sql`clock_timestamp()`;
  const [row] = await rowsOf<Delivery>(
    db,
    sql`
    select d.token, ${timeText(sql`d.seen_at`)} as "seenAt", count(*)::int as count
    from push_devices d
    join users u on u.id=d.user_id and u.organisation_id=d.organisation_id
    join notification_receipts r on ${awake(at)}
    where d.id=${alert.deviceId} and d.user_id=${alert.userId}
      and d.organisation_id=${alert.organisationId} and ${openOrganisation(sql`d.organisation_id`)}
      and u.status='active' and u.scim_deleted_at is null
      and r.pushed_at=${alert.pushedAt}::timestamptz and r.opened_at is null and ${recent(at)}
    group by d.id`,
  );
  return row;
}

// All receipts from one claim share a timestamp, down to the microsecond.
export async function releasePhoneAlerts(db: Database, alerts: PhoneAlert[]) {
  if (alerts.length) {
    await db.execute(sql`update notification_receipts r set pushed_at=null
      where r.user_id in ${alerts.map((alert) => alert.userId)}
        and r.pushed_at=${alerts[0].pushedAt}::timestamptz
        and ${openOrganisation(sql`r.organisation_id`)}`);
  }
}
