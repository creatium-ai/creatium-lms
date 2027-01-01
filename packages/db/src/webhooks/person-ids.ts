import { sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

interface Receiver {
  organisationId: string;
  webhookId: string;
  /** The outside tool the webhook belongs to. */
  toolId: string | null;
  /** It is the system that manages the people. */
  directoryIds: boolean;
}

/** Where the ids of a webhook are kept: with those of its tool, or by themselves. */
const placeOf = ({ webhookId, toolId }: Receiver) =>
  toolId === null
    ? { table: sql`webhook_subjects`, owner: sql`webhook_id`, id: webhookId }
    : { table: sql`lti_subjects`, owner: sql`tool_id`, id: toolId };

/**
 * The id the other system knows each person by: random, and made the first time. A webhook of a
 * tool has the `sub` of that tool's launches. Any other has ids of its own, so that two systems
 * cannot match people. Only the system that manages the people has the ids of the directory sync,
 * which are our own. Somebody who is not there any more gets none.
 */
export async function webhookPersonIds(
  db: Database,
  receiver: Receiver,
  userIds: readonly string[],
): Promise<Map<string, string>> {
  if (userIds.length === 0 || receiver.directoryIds) {
    return new Map(userIds.map((id) => [id, id]));
  }
  const { table, owner, id } = placeOf(receiver);
  const { organisationId } = receiver;
  // In one order, so that two servers never wait for each other.
  await db.execute(sql`insert into ${table} (${owner}, user_id, organisation_id)
    select ${id}::uuid, u.id, u.organisation_id from users u
    where u.organisation_id = ${organisationId} and u.id in ${[...userIds]}
    order by u.id
    on conflict (${owner}, user_id) do nothing`);
  const found = await rowsOf<{ userId: string; subject: string }>(
    db,
    sql`select user_id::text as "userId", subject::text as "subject" from ${table}
      where ${owner} = ${id} and organisation_id = ${organisationId} and user_id in ${[...userIds]}`,
  );
  return new Map(found.map(({ userId, subject }) => [userId, subject]));
}
