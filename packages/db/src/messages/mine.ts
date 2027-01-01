import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { messageOptOuts } from '../schema.js';
import { type Database } from '../sign-in.js';
import { otherIn, withMe, type Me } from './names.js';
import { dropNotice } from './notice.js';

/** Turns messages on or off for one person. What they wrote and got stays. */
export function setMyMessages(db: Database, me: Me, on: boolean): Promise<void> {
  return db.transaction(async (tx) => {
    await holdOpenCompany(tx, me.organisationId, 'share');
    if (on) {
      await tx
        .delete(messageOptOuts)
        .where(
          and(
            eq(messageOptOuts.userId, me.id),
            eq(messageOptOuts.organisationId, me.organisationId),
          ),
        );
      return;
    }
    const row = { userId: me.id, organisationId: me.organisationId };
    await tx.insert(messageOptOuts).values(row).onConflictDoNothing();
  });
}

/** Holds a conversation of mine for a change, and says who the other one is. */
export async function holdConversation(
  tx: Transaction,
  me: Me,
  id: string,
): Promise<Me | undefined> {
  await holdOpenCompany(tx, me.organisationId, 'share');
  const [held] = await rowsOf<{ other: string }>(
    tx,
    sql`select ${otherIn(me.id)} as other from message_conversations m
      where m.id = ${id} and ${withMe(me)} for no key update`,
  );
  return (held as typeof held | undefined) && { ...me, id: held.other };
}

const mySide = (me: Me) => sql`m.first_user_id = ${me.id}`;

/** Everything up to this message is read. An older one never takes that back. */
export function readUpTo(
  db: Database,
  me: Me,
  { conversationId, messageId }: { conversationId: string; messageId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await holdConversation(tx, me, conversationId))) {
      return false;
    }
    const saved = await rowsOf<{ id: string }>(
      tx,
      sql`update message_conversations m set
          first_read_at = case when ${mySide(me)}
            then greatest(m.first_read_at, x.created_at) else m.first_read_at end,
          second_read_at = case when ${mySide(me)}
            then m.second_read_at else greatest(m.second_read_at, x.created_at) end
        from messages x where m.id = ${conversationId} and ${withMe(me)}
          and x.id = ${messageId} and x.conversation_id = m.id
        returning m.id`,
    );
    await dropNotice(tx, me, { conversationId });
    return saved.length > 0;
  });
}

/** Blocks the other one, or takes that back. They are never told. */
export function blockOther(
  db: Database,
  me: Me,
  { conversationId, blocked }: { conversationId: string; blocked: boolean },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await holdConversation(tx, me, conversationId))) {
      return false;
    }
    const mark = (column: 'first_blocked_at' | 'second_blocked_at') => {
      const name = sql.raw(`m.${column}`);
      return blocked ? sql`coalesce(${name}, now())` : sql`null::timestamptz`;
    };
    await tx.execute(sql`update message_conversations m set
        first_blocked_at = case when ${mySide(me)}
          then ${mark('first_blocked_at')} else m.first_blocked_at end,
        second_blocked_at = case when ${mySide(me)}
          then m.second_blocked_at else ${mark('second_blocked_at')} end
      where m.id = ${conversationId} and ${withMe(me)}`);
    if (blocked) {
      await dropNotice(tx, me, { conversationId, always: true });
    }
    return true;
  });
}

/** Deletes a message of mine for both. Somebody else's, or one that is not there: false. */
export function deleteMyMessage(
  db: Database,
  me: Me,
  { conversationId, messageId }: { conversationId: string; messageId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const other = await holdConversation(tx, me, conversationId);
    if (!other) {
      return false;
    }
    const gone = await rowsOf<{ id: string }>(
      tx,
      sql`update messages set body = null, deleted_at = coalesce(deleted_at, now())
        where id = ${messageId} and conversation_id = ${conversationId}
          and organisation_id = ${me.organisationId} and sender_id = ${me.id} returning id`,
    );
    await dropNotice(tx, other, { conversationId });
    return gone.length > 0;
  });
}
