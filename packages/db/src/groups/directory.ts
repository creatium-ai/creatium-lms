import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { nobodyIn } from '../audit-actor.js';
import { recordAudit, type AuditActor, type AuditEvent, type Transaction } from '../audit.js';
import { isBusy } from '../change-by-hand.js';
import { rowsOf } from '../courses/raw.js';
import { groupMembers as members, groups, users } from '../schema.js';
import { type Database } from '../sign-in.js';

const writer = { source: 'directory', sourceId: 'keycloak' };
const ours = (organisationId: string) =>
  and(
    eq(members.organisationId, organisationId),
    eq(members.source, writer.source),
    eq(members.sourceId, writer.sourceId),
  );

interface Person {
  organisationId: string;
  id: string;
}

/** Every directory group of one person, as their sign-in token says. */
export interface DirectoryList {
  paths: string[];
  /** When the token was made. A list from before the one applied last is out of date. */
  issuedAt: Date;
}

interface Change {
  groupId: string;
  adding: boolean;
}

// Both sets in one snapshot. With `lock` the groups are locked in id order, and a path that an
// admin changed while this waited adds nobody.
function differences(
  db: Database,
  { organisationId, id }: Person,
  { paths, issuedAt }: DirectoryList,
  lock: boolean,
) {
  const wanted = db
    .select({ id: groups.id, path: groups.directoryPath })
    .from(groups)
    .where(and(eq(groups.organisationId, organisationId), inArray(groups.directoryPath, paths)));
  const held = db
    .select({ groupId: members.groupId })
    .from(members)
    .where(and(ours(organisationId), eq(members.userId, id)));
  const applied = db.select({ at: users.directoryGroupsAt }).from(users).where(eq(users.id, id));
  return rowsOf<Change>(
    db,
    sql`
    select g.id as "groupId", h.group_id is null as adding
    from (${wanted}) w full join (${held}) h on w.id = h.group_id
    join groups g on g.id = coalesce(w.id, h.group_id)
    where g.directory_path is not null
      and (w.id is null or (h.group_id is null and w.directory_path = g.directory_path))
      and coalesce((${applied}) <= ${issuedAt.toISOString()}::timestamptz, true)
    ${lock ? sql`order by g.id for share of g` : sql`limit 1`}`,
  );
}

const event = (targetId: string, adding: boolean, count = 1): AuditEvent => ({
  action: adding ? 'group.members_added' : 'group.members_removed',
  targetId,
  details: { people: String(count) },
});

// Adds first, so a course that the old and the new group both give is never taken away between.
async function apply(tx: Transaction, { organisationId, id: userId }: Person, changes: Change[]) {
  const add = changes.filter((row) => row.adding);
  const remove = changes.filter((row) => !row.adding).map((row) => row.groupId);
  const events: AuditEvent[] = [];
  if (add.length) {
    const rows = add.map(({ groupId }) => ({ organisationId, groupId, userId, ...writer }));
    const added = await tx
      .insert(members)
      .values(rows)
      .onConflictDoNothing()
      .returning({ id: members.groupId });
    events.push(...added.map(({ id }) => event(id, true)));
  }
  if (remove.length) {
    const removed = await tx
      .delete(members)
      .where(
        and(ours(organisationId), eq(members.userId, userId), inArray(members.groupId, remove)),
      )
      .returning({ id: members.groupId });
    events.push(...removed.map(({ id }) => event(id, false)));
  }
  await recordAudit(tx, nobodyIn(organisationId), events);
}

async function syncOnce(tx: Transaction, person: Person, list: DirectoryList) {
  await tx.execute(sql`set local lock_timeout = '1s'`);
  // One list at a time for one person, or two at once could leave a mix of both.
  const [here] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, person.id),
        eq(users.organisationId, person.organisationId),
        ne(users.status, 'deactivated'),
      ),
    )
    .for('no key update');
  const changes = here ? await differences(tx, person, list, true) : [];
  if (changes.length === 0) {
    return;
  }
  // The rules wait five seconds for this row. Here somebody is waiting for a page.
  await tx.execute(sql`select 1 from enrolment_rule_versions
    where organisation_id = ${person.organisationId} for update`);
  await apply(tx, person, changes);
  // Not through the schema: the person's own details did not change, and `updated_at` says when.
  await tx.execute(sql`update users set directory_groups_at = ${list.issuedAt.toISOString()}
    where id = ${person.id}`);
}

/**
 * Brings a person's place in the linked groups in line with their directory groups. Reads once and
 * writes nothing when it already is. False when another change was in the way: nobody is kept from
 * signing in for that, and the next request does it.
 */
export async function followDirectory(
  db: Database,
  person: Person,
  list: DirectoryList,
): Promise<boolean> {
  if ((await differences(db, person, list, false)).length === 0) {
    return true;
  }
  try {
    await db.transaction((tx) => syncOnce(tx, person, list), { isolationLevel: 'read committed' });
    return true;
  } catch (err) {
    if (isBusy(err)) {
      return false;
    }
    throw err;
  }
}

/** An admin changed or removed the link. Never load the whole membership list into the API. */
export async function withdrawDirectory(tx: Transaction, actor: AuditActor, groupId: string) {
  const where = and(ours(actor.organisationId), eq(members.groupId, groupId));
  const [{ count }] = await rowsOf<{ count: number }>(
    tx,
    sql`with gone as (delete from ${members} where ${where} returning 1)
        select count(*)::int as count from gone`,
  );
  if (count) {
    await recordAudit(tx, actor, event(groupId, false, count));
  }
}
