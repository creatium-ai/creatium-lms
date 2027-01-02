import { sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { isUnopened } from '../courses/unopened.js';
import { pathOf, type UnitStep } from '../org-units-read.js';
import { openScene, stillAllowed } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import type { Database } from '../sign-in.js';
import { wholeOrganisation } from '../unit-scope.js';
import { atLimit, courseName } from './change.js';
import { listNotifications } from './read.js';
import { active } from './send.js';

interface Result {
  title: string;
  recipients: number;
  opened: number;
  waiting: number;
  started: number | null;
  teams: { id: string; name: string; path: UnitStep[]; percent: number; twin: boolean }[];
  reminder: 'none' | 'ready' | 'early' | 'sent';
}
const early = sql`n.sent_at>now()-interval '24 hours'`;
const teamShares = (org: string) => sql`(select coalesce(jsonb_agg(
 jsonb_build_object('id',id,'name',name,'path',path,'percent',percent,'twin',twin)
 order by name,id),'[]'::jsonb) from (
 select org_units.id,org_units.name,${pathOf(wholeOrganisation(org))} as path,
 exists(select 1 from org_units twin where twin.organisation_id=org_units.organisation_id
 and twin.kind='team' and twin.name=org_units.name and twin.id<>org_units.id
 and twin.parent_id is not distinct from org_units.parent_id) as twin,
 round(100.0*count(distinct r.user_id) filter(where r.opened_at is not null)
 /count(distinct r.user_id))::int as percent from received r
 join org_unit_members m on m.organisation_id=r.organisation_id and m.user_id=r.user_id
 join org_units on org_units.organisation_id=m.organisation_id and org_units.id=m.org_unit_id
 where org_units.kind='team' group by org_units.id having count(distinct r.user_id)>=3) shares)`;
const starts = sql`(select min(a.started_at) from enrolments e join attempts a
 on a.enrolment_id=e.id and a.organisation_id=e.organisation_id and a.item_id is null
 and not ${isUnopened(sql`a`)}
 where e.user_id=r.user_id and e.organisation_id=r.organisation_id and e.course_id=n.course_id)`;

/** Synced teams may share a name and a place. Those get a short ID, also when only one is here. */
function labelled(teams: Result['teams']) {
  const rows = teams.map(({ path, ...team }) => ({
    ...team,
    path: path.map((step) => step.name).join(' / '),
  }));
  return rows.map(({ id, name, path, percent, twin }) => {
    const same = rows.filter((one) => one.name === name && one.path === path);
    const isShared = twin || same.length > 1;
    return { name: isShared ? `${name} (${id.slice(0, 8)})` : name, path, percent };
  });
}

export async function notificationResult(db: Database, org: string, id: string) {
  const [row] = await rowsOf<Result>(
    db,
    sql`
 with received as (select * from notification_receipts where organisation_id=${org} and notification_id=${id})
 select n.title,count(r.user_id)::int as recipients,count(r.opened_at)::int as opened,
 count(*) filter(where r.opened_at is null and ${active})::int as waiting,
 case when n.course_id is not null then count(*) filter(where ${starts}>n.sent_at)::int end as started,
 ${teamShares(org)} as teams,
 case when n.reminded then 'sent'
 when n.reminder or not coalesce(bool_or(r.opened_at is null and ${active}),false) then 'none'
 when ${early} then 'early' else 'ready' end as reminder
 from notifications n left join received r on r.notification_id=n.id
 left join users u on u.id=r.user_id and u.organisation_id=n.organisation_id
 where n.organisation_id=${org} and n.id=${id} and n.conversation_id is null
 and n.sent_at is not null group by n.id`,
  );
  if (!row) {
    return;
  }
  const { started, teams, ...rest } = row;
  return { ...rest, teams: labelled(teams), ...(started === null ? {} : { started }) };
}

// Claim the original and copy only unopened receipts in the same statement.
// Locking the receipts orders a simultaneous open before or after delivery.
async function deliverReminder(tx: Transaction, org: string, id: string) {
  const [row] = await rowsOf<{ id: string; title: string }>(
    tx,
    sql`
 with recipients as (
 select r.user_id from notification_receipts r join users u
 on u.id=r.user_id and u.organisation_id=r.organisation_id
 where r.organisation_id=${org} and r.notification_id=${id}
 and r.opened_at is null and ${active} for update of r
 ), original as (
 update notifications n set reminded=true where n.organisation_id=${org} and n.id=${id}
 and n.conversation_id is null and not n.reminder and not n.reminded and not (${early}) and exists(select 1 from recipients)
 returning n.*
 ), copy as (
 insert into notifications (organisation_id,title,message,course_id,audience,audience_name,sent_at,reminder)
 select organisation_id,title,message,course_id,'people','Unopened',now(),true from original
 returning id,title,organisation_id
 ), delivered as (
 insert into notification_receipts(organisation_id,notification_id,user_id)
 select organisation_id,id,user_id from copy cross join recipients
 ) select id,title from copy`,
  );
  return row;
}

/** The message to remind of. Its course is locked first, as everywhere, before the company. */
async function readOriginal(tx: Transaction, org: string, id: string) {
  const [original] = await rowsOf<{ course_id: string | null }>(
    tx,
    sql`select course_id from notifications
        where organisation_id=${org} and id=${id} and conversation_id is null
          and sent_at is not null`,
  );
  // Course deletion can clear the link while we wait. Delivery reads it again.
  if (original?.course_id) {
    await courseName(tx, org, original.course_id);
  }
  return original as typeof original | undefined;
}

export function remindNotification(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  id: string,
) {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return 'not_allowed' as const;
    }
    const org = actor.organisationId;
    const original = await readOriginal(tx, org, id);
    const limited = await atLimit(tx, org);
    if (!(await stillAllowed(scene))) {
      return 'not_allowed' as const;
    }
    if (!original) {
      return 'not_found' as const;
    }
    if (limited) {
      return 'limit' as const;
    }
    const copy = await deliverReminder(tx, org, id);
    if (!copy) {
      return 'unavailable' as const;
    }
    await recordAudit(tx, actor, {
      action: 'notification.reminded',
      targetId: id,
      details: { title: copy.title },
    });
    return (await listNotifications(tx, org, { limit: 1, id: copy.id }))[0];
  });
}
