import { and, eq, sql } from 'drizzle-orm';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { pushDevices } from '../schema.js';
import type { Database } from '../sign-in.js';

interface Owner {
  organisationId: string;
  id: string;
}

type Device = Pick<typeof pushDevices.$inferInsert, 'token' | 'platform' | 'timeZone'>;

const sameOwner = sql`push_devices.user_id=excluded.user_id
  and push_devices.organisation_id=excluded.organisation_id`;

export async function registerDevice(db: Database, owner: Owner, device: Device) {
  const { organisationId, id } = owner;
  const { token, platform, timeZone } = device;
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, organisationId, 'share');
    // Serialize the device cap for this person.
    await tx.execute(sql`select id from users where id=${id}
      and organisation_id=${organisationId} for no key update`);
    // ICU and Postgres can ship different time zone lists. A zone unknown to
    // Postgres would stop the whole sweep when it checks quiet hours.
    const saved = await rowsOf(
      tx,
      sql`
      insert into push_devices (organisation_id,user_id,token,platform,time_zone,seen_at)
      select ${organisationId},${id},${token},${platform},name,clock_timestamp()
      from pg_timezone_names where name=${timeZone}
      on conflict (md5(token)) do update set
        id=case when ${sameOwner} then push_devices.id else excluded.id end,
        organisation_id=excluded.organisation_id, user_id=excluded.user_id,
        platform=excluded.platform, time_zone=excluded.time_zone,
        seen_at=greatest(excluded.seen_at,push_devices.seen_at + interval '1 microsecond'),
        created_at=case when ${sameOwner} then push_devices.created_at else excluded.created_at end
      where push_devices.token=excluded.token returning id`,
    );
    if (!saved.length) {
      return false;
    }
    await tx.execute(sql`delete from push_devices where id in (
      select id from push_devices where organisation_id=${organisationId} and user_id=${id}
      order by seen_at desc,id desc offset 10)
      and organisation_id=${organisationId} and user_id=${id}`);
    return true;
  });
}

export async function removeDevice(db: Database, owner: Owner, token: string) {
  await db
    .delete(pushDevices)
    .where(
      and(
        eq(pushDevices.organisationId, owner.organisationId),
        eq(pushDevices.userId, owner.id),
        eq(pushDevices.token, token),
      ),
    );
}

// Only remove the registration used for this request.
export async function forgetRefusedDevice(db: Database, id: string, seenAt: string) {
  await db.execute(sql`delete from push_devices where id=${id} and seen_at=${seenAt}::timestamptz`);
}
