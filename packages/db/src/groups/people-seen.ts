import { sql, type SQL } from 'drizzle-orm';
import { groupMembers, groups } from '../schema.js';
import { type Database } from '../sign-in.js';
import { groupColumns, inOrganisation, memberCountOf, ownId } from './read.js';
import { type GroupRecord, type GroupSeen } from './types.js';

/** A person is in the group from their first row on, whoever else holds them later. */
const lastAddedOf = (groupId: SQL): SQL<Date | null> =>
  sql<Date | null>`(select max(came.at) from (select min(${groupMembers.createdAt}) as at from ${groupMembers} where ${groupMembers.groupId} = ${groupId} group by ${groupMembers.userId}) came)`.mapWith(
    groupMembers.createdAt,
  );

/** One group with what a deletion compares. `findGroup` counts from the index alone, for the rest. */
export async function findGroupToChange(
  db: Database,
  organisationId: string,
  id: string,
): Promise<GroupRecord | undefined> {
  const [group] = await db
    .select({
      ...groupColumns,
      memberCount: memberCountOf(ownId),
      lastAddedAt: lastAddedOf(ownId),
    })
    .from(groups)
    .where(inOrganisation(organisationId, id));
  return group;
}

interface PeopleIn {
  members: number;
  lastAddedAt: Date | null;
}

/**
 * How many people are in a group that is about to be deleted, and when the newest came in. Nobody
 * leaves it before the transaction ends: the rows are locked in the order a removal locks them,
 * after the group itself, which the caller has locked already so that nobody comes in either.
 */
export async function lockAndCountMembers(tx: Database, groupId: string): Promise<PeopleIn> {
  const { rows } = (await tx.execute(sql`
    select count(*)::int as members, max(came.at) as last_added_at
    from (
      select min(held.created_at) as at
      from (
        select m.user_id, m.created_at from group_members m
        where m.group_id = ${groupId}::uuid
        order by m.user_id
        for update of m
      ) held
      group by held.user_id
    ) came`)) as unknown as { rows: { members: number; last_added_at: string | null }[] };
  const [{ members, last_added_at: last }] = rows;
  return { members, lastAddedAt: last === null ? null : new Date(last) };
}

/** One who left and one who came are the same number, so the newest one's time counts too. */
export const othersIn = (now: PeopleIn, seen: GroupSeen): boolean =>
  (seen.members !== undefined && seen.members !== now.members) ||
  (seen.lastAddedAt !== undefined && seen.lastAddedAt?.getTime() !== now.lastAddedAt?.getTime());
