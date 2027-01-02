import { and, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { holdOpenCompany } from '../company-access.js';
import { rowsOf, timeText } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { users } from '../schema.js';
import { type Me } from './names.js';
import { addNotice } from './notice.js';
import { type CourseRoles, mayWriteTo } from './reach.js';
import { getMessageSettings } from './settings.js';

/** What one person can do, so that nobody is flooded. */
export const MESSAGE_LIMITS = { inMinute: 20, inDay: 300, newPeopleInDay: 20, reportsInDay: 20 };

export interface NewMessage {
  id: string;
  personId: string;
  text: string;
}
export interface SentMessage {
  id: string;
  conversationId: string;
  text: string;
  at: string;
}
/** `unreachable` covers every reason at once, so nobody can find out that they were blocked. */
export type SendRefusal = 'unreachable' | 'limit' | 'used_id';
export type SendResult = { ok: true; message: SentMessage } | { ok: false; refused: SendRefusal };

/** Puts the messages of one person in a row, so two at once can't both pass a limit. */
export async function holdSender(tx: Transaction, { organisationId, id }: Me): Promise<boolean> {
  const [me] = await tx
    .select({ status: users.status })
    .from(users)
    .where(and(eq(users.organisationId, organisationId), eq(users.id, id)))
    .for('no key update');
  await holdOpenCompany(tx, organisationId, 'share');
  return (me as typeof me | undefined)?.status === 'active';
}

/** The same message, sent again after a lost answer. */
async function sentBefore(tx: Transaction, me: Me, { id, personId, text }: NewMessage) {
  const [found] = await rowsOf<SentMessage & { same: boolean }>(
    tx,
    sql`select x.id, x.conversation_id as "conversationId", x.body as text,
        ${timeText(sql`x.created_at`)} as at,
        x.organisation_id = ${me.organisationId} and x.sender_id = ${me.id}
          and ${personId}::uuid in (m.first_user_id, m.second_user_id)
          and x.body is not distinct from ${text} as same
      from messages x join message_conversations m on m.id = x.conversation_id
      where x.id = ${id}`,
  );
  return found as typeof found | undefined;
}

const mine = (me: Me) => sql`organisation_id = ${me.organisationId}`;

/** Deleted messages count as well: deleting one never makes room for another. */
async function overLimit(tx: Transaction, me: Me, personId: string): Promise<boolean> {
  const { inMinute, inDay, newPeopleInDay } = MESSAGE_LIMITS;
  const [count] = await rowsOf<{ over: boolean }>(
    tx,
    sql`select (select count(*) >= ${inDay}
          or count(*) filter (where created_at > now() - interval '1 minute') >= ${inMinute}
        from messages where ${mine(me)} and sender_id = ${me.id}
          and created_at > now() - interval '1 day')
      or (not exists (select 1 from message_conversations where ${mine(me)}
          and first_user_id = least(${me.id}::uuid, ${personId}::uuid)
          and second_user_id = greatest(${me.id}::uuid, ${personId}::uuid))
        and (select count(*) >= ${newPeopleInDay} from message_conversations where ${mine(me)}
          and created_at > now() - interval '1 day'
          and (first_user_id = ${me.id} and started_by_first
            or second_user_id = ${me.id} and not started_by_first))) as over`,
  );
  return count.over;
}

/** Holds what the two already wrote, so a block in the same moment comes before or after. */
const holdPair = (tx: Transaction, me: Me, personId: string) =>
  tx.execute(sql`select id from message_conversations where ${mine(me)}
    and first_user_id = least(${me.id}::uuid, ${personId}::uuid)
    and second_user_id = greatest(${me.id}::uuid, ${personId}::uuid) for no key update`);

async function isReachable(tx: Transaction, me: Me, { personId, roles }: To): Promise<boolean> {
  const found = await rowsOf<{ id: string }>(
    tx,
    sql`select u.id from users u where u.id = ${personId} and ${mayWriteTo(me, roles)}`,
  );
  return found.length > 0;
}
interface To {
  personId: string;
  roles: CourseRoles;
}

/** The time comes after the lock, so the messages of a conversation are in the order they came. */
async function write(tx: Transaction, me: Me, given: NewMessage): Promise<SentMessage> {
  const pair = sql`least(${me.id}::uuid, ${given.personId}::uuid),
    greatest(${me.id}::uuid, ${given.personId}::uuid)`;
  const [message] = await rowsOf<SentMessage>(
    tx,
    sql`with pair as (
        insert into message_conversations as m
          (organisation_id, first_user_id, second_user_id, started_by_first, last_message_at)
        values (${me.organisationId}, ${pair}, ${me.id}::uuid < ${given.personId}::uuid,
          clock_timestamp())
        on conflict (organisation_id, first_user_id, second_user_id) do update
          set last_message_at =
            greatest(m.last_message_at + interval '1 microsecond', clock_timestamp())
        returning id, organisation_id, last_message_at)
      insert into messages (id, organisation_id, conversation_id, sender_id, body, created_at)
      select ${given.id}::uuid, organisation_id, id, ${me.id}::uuid, ${given.text}, last_message_at
      from pair
      returning id, conversation_id as "conversationId", body as text,
        ${timeText(sql`created_at`)} as at`,
  );
  return message;
}

/** Sends one message. Every rule is asked here, in the transaction that writes it. */
export function sendMessage(
  db: Database,
  me: Me,
  roles: CourseRoles,
  given: NewMessage,
): Promise<SendResult> {
  const refused = (reason: SendRefusal): SendResult => ({ ok: false, refused: reason });
  return db.transaction(async (tx): Promise<SendResult> => {
    const isActive = await holdSender(tx, me);
    const { enabled } = await getMessageSettings(tx, me.organisationId, 'share');
    if (!isActive || !enabled) {
      return refused('unreachable');
    }
    const before = await sentBefore(tx, me, given);
    if (before) {
      const { same, ...message } = before;
      return same ? { ok: true, message } : refused('used_id');
    }
    await holdPair(tx, me, given.personId);
    if (!(await isReachable(tx, me, { personId: given.personId, roles }))) {
      return refused('unreachable');
    }
    if (await overLimit(tx, me, given.personId)) {
      return refused('limit');
    }
    const message = await write(tx, me, given);
    await addNotice(tx, { ...me, id: given.personId }, message.conversationId);
    return { ok: true, message };
  });
}
