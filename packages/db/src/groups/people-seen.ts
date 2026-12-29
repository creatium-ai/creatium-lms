import { sql, type SQL } from 'drizzle-orm';
import { groupMembers, groups } from '../schema.js';
import { type Database } from '../sign-in.js';
import { groupColumns, inOrganisation, memberCountOf, ownId } from './read.js';
import { type GroupRecord } from './types.js';

/**
 * Stands for exactly these ids, each given once: an aggregate over rows with one `id` each. A
 * number and a time would not do, as somebody can come in with an older time than those seen.
 */
const HASH_OF_IDS = sql<string>`encode(sha256(
  coalesce(string_agg(uuid_send(held.id), ''::bytea order by held.id), ''::bytea)), 'hex')`;

const membersHashOf = (groupId: SQL): SQL<string> =>
  sql<string>`(select ${HASH_OF_IDS} from (select distinct ${groupMembers.userId} as id from ${groupMembers} where ${groupMembers.groupId} = ${groupId}) held)`;

/** One group with what a deletion compares. `findGroup` is for those who delete nothing. */
export async function findGroupToChange(
  db: Database,
  organisationId: string,
  id: string,
): Promise<GroupRecord | undefined> {
  const [group] = await db
    .select({
      ...groupColumns,
      directoryPath: groups.directoryPath,
      memberCount: memberCountOf(ownId),
      membersHash: membersHashOf(ownId),
    })
    .from(groups)
    .where(inOrganisation(organisationId, id));
  return group;
}

interface PeopleIn {
  members: number;
  hash: string;
}

/**
 * Who is in a group that is about to be deleted: how many, and what stands for them. Nobody leaves
 * it before the transaction ends: the rows are locked in the order a removal locks them, after the
 * group itself, which the caller has locked already so that nobody comes in either.
 */
export async function lockMembers(tx: Database, groupId: string): Promise<PeopleIn> {
  const { rows } = (await tx.execute(sql`
    select count(*)::int as members, ${HASH_OF_IDS} as hash
    from (
      select distinct locked.user_id as id
      from (
        select m.user_id from group_members m
        where m.group_id = ${groupId}::uuid
        order by m.user_id
        for update of m
      ) locked
    ) held`)) as unknown as { rows: PeopleIn[] };
  return rows[0];
}
