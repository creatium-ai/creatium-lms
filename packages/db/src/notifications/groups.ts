import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { openScene, stillAllowed } from '../people/change.js';
import type { PeopleActor, PeoplePolicy } from '../people/types.js';
import { notificationGroups as groups, notificationGroupMembers as members } from '../schema.js';
import type { Database } from '../sign-in.js';
import { active } from './send.js';

const missing = 'not_found';
const maxGroups = 50;
const fields = { id: groups.id, name: groups.name };
const owned = (org: string, id: string) => and(eq(groups.organisationId, org), eq(groups.id, id));

export function listNotificationGroups(db: Database, org: string) {
  return db
    .select(fields)
    .from(groups)
    .where(eq(groups.organisationId, org))
    .orderBy(sql`lower(${groups.name})`)
    .limit(maxGroups);
}

export interface UnavailablePeople {
  unavailable: number[];
}

export type NotificationAudience =
  | { kind: 'everyone' }
  | { kind: 'people'; ids: string[] }
  | { kind: 'group'; id: string; name?: string }
  | { kind: 'team' | 'course'; id: string };

const validSize = (ids: string[]) => ids.length > 0 && ids.length <= 500;

// Lock the sender with the recipients before openScene or the company lock.
// Two admins can select each other, and status changes take user locks in ID order.
export async function lockAudience(
  tx: Transaction,
  actor: PeopleActor,
  audience: NotificationAudience,
) {
  const { organisationId: org } = actor;
  let ids;
  if (audience.kind === 'group') {
    ids = sql`(select user_id from notification_group_members
      where organisation_id=${org} and group_id=${audience.id} union all select ${actor.id}::uuid)`;
  } else if (audience.kind === 'people' && validSize(audience.ids)) {
    ids = [actor.id, ...audience.ids];
  } else {
    return;
  }
  await tx.execute(sql`select u.id from users u where u.organisation_id=${org}
    and u.id in ${ids} and ${active} order by u.id for no key update`);
}

export async function checkPeople(tx: Transaction, org: string, ids: string[]) {
  if (!validSize(ids)) {
    return missing;
  }
  const found = await rowsOf<{ id: string }>(
    tx,
    sql`select u.id from users u where u.organisation_id=${org} and u.id in ${ids} and ${active} for key share`,
  );
  if (found.length === ids.length) {
    return;
  }
  const available = new Set(found.map(({ id }) => id));
  const unavailable = ids.flatMap((id, i) => (available.has(id.toLowerCase()) ? [] : [i]));
  return unavailable.length ? { unavailable } : missing;
}

export async function savedGroup(
  tx: Transaction,
  org: string,
  { id, name }: { id: string; name?: string },
) {
  const [group] = await tx.select(fields).from(groups).where(owned(org, id)).for('share');
  if (!group) {
    return;
  }
  if (name !== undefined && name !== group.name) {
    return 'renamed_group' as const;
  }
  const rows = await rowsOf<{ id: string }>(
    tx,
    sql`
 select u.id from notification_group_members m join users u
 on u.id=m.user_id and u.organisation_id=m.organisation_id
 where m.organisation_id=${org} and m.group_id=${id} and ${active} for key share of u`,
  );
  return rows.length ? { name: group.name, ids: rows.map((r) => r.id) } : ('empty_group' as const);
}

type Change = { name: string; ids: string[] } | { id: string; name: string } | { id: string };
async function saveGroup(
  tx: Transaction,
  actor: PeopleActor,
  input: { name: string; ids: string[] },
) {
  const { organisationId } = actor;

  if ((await tx.$count(groups, eq(groups.organisationId, organisationId))) >= maxGroups) {
    return 'full' as const;
  }
  const [group] = await tx
    .insert(groups)
    .values({ organisationId, name: input.name })
    .returning(fields);
  await tx
    .insert(members)
    .values(input.ids.map((userId) => ({ organisationId, userId, groupId: group.id })));
  await recordAudit(tx, actor, {
    action: 'notification_group.saved',
    targetId: group.id,
    details: {},
  });
  return group;
}

async function validateGroup(tx: Transaction, org: string, input: Change) {
  if (!('name' in input)) {
    return;
  }
  if ('ids' in input) {
    const refused = await checkPeople(tx, org, input.ids);
    if (refused) {
      return refused;
    }
  } else {
    const [current] = await tx.select(fields).from(groups).where(owned(org, input.id));
    if (!current || current.name === input.name) {
      return current ?? missing;
    }
  }
  const other = 'id' in input ? sql`and id<>${input.id}` : sql``;
  const duplicate = await rowsOf(
    tx,
    sql`select id from notification_groups where organisation_id=${org}
 and lower(name)=lower(${input.name}) ${other}`,
  );
  if (duplicate.length) {
    return 'duplicate' as const;
  }
}
async function changeGroup(tx: Transaction, actor: PeopleActor, input: Change) {
  const { organisationId: org } = actor;
  const result = await validateGroup(tx, org, input);
  if (result) {
    return result;
  }
  if ('ids' in input) {
    return saveGroup(tx, actor, input);
  }
  const where = owned(org, input.id);
  const rename = 'name' in input;
  const [group] = rename
    ? await tx.update(groups).set({ name: input.name }).where(where).returning(fields)
    : await tx.delete(groups).where(where).returning(fields);
  if (!group) {
    return missing;
  }
  const targetId = group.id;
  await recordAudit(
    tx,
    actor,
    rename
      ? { action: 'notification_group.renamed', targetId, details: {} }
      : { action: 'notification_group.deleted', targetId, details: { name: group.name } },
  );
  return group;
}

export function changeNotificationGroup(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: Change,
) {
  return db.transaction(async (tx) => {
    const scene = await openScene(tx, actor, policy);
    if (!scene) {
      return 'not_allowed' as const;
    }
    await holdOpenCompany(tx, actor.organisationId, 'no key update');
    if (!(await stillAllowed(scene))) {
      return 'not_allowed' as const;
    }
    return changeGroup(tx, actor, input);
  });
}
