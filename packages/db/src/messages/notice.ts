import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { mineIn, type Me } from './names.js';

/** Somebody's messages in `m` that I have not read and that are still there. */
export const unreadIn = (me: string): SQL =>
  sql`exists (select 1 from messages x where x.conversation_id = m.id
    and x.organisation_id = m.organisation_id and x.sender_id <> ${me} and x.deleted_at is null
    and x.created_at > coalesce(${mineIn(me, 'read_at')}, '-infinity'))`;

const mineOf = ({ organisationId, id }: Me, conversationId: string): SQL =>
  sql`n.organisation_id = ${organisationId} and n.conversation_id = ${conversationId}
    and exists (select 1 from notification_receipts r where r.notification_id = n.id
      and r.organisation_id = n.organisation_id and r.user_id = ${id})`;

/**
 * One notice in the bell for a conversation, until it is read: later messages add none. One that was
 * marked as read without opening the conversation is new again, so it counts and alerts as before.
 * Its words name nobody, and the phone alert only says how many notices there are, in waking hours.
 */
export const addNotice = (tx: Transaction, to: Me, conversationId: string) =>
  tx.execute(sql`with again as (
      update notification_receipts r set opened_at = null,
        sent_at = case when r.opened_at is null then r.sent_at else now() end,
        pushed_at = case when r.opened_at is null then r.pushed_at end
      from notifications n
      where n.organisation_id = ${to.organisationId} and n.conversation_id = ${conversationId}
        and r.organisation_id = n.organisation_id and r.notification_id = n.id
        and r.user_id = ${to.id}
      returning r.notification_id), made as (
      insert into notifications
        (organisation_id, title, message, audience, audience_name, sent_at, conversation_id)
      select ${to.organisationId}::uuid, 'New message', 'Open it to read it.', 'people',
        '1 person', now(), ${conversationId}::uuid
      where not exists (select 1 from again)
      returning id, organisation_id)
    insert into notification_receipts (organisation_id, notification_id, user_id)
    select organisation_id, id, ${to.id}::uuid from made`);

/** Takes the notice away once nothing in the conversation is unread. `always`: also before that. */
export const dropNotice = (
  tx: Transaction,
  of: Me,
  { conversationId, always = false }: { conversationId: string; always?: boolean },
) =>
  tx.execute(sql`delete from notifications n where ${mineOf(of, conversationId)}
    and (${always} or not exists (select 1 from message_conversations m
      where m.id = n.conversation_id and m.organisation_id = n.organisation_id
        and ${unreadIn(of.id)}))`);
