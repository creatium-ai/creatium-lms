import { sql, type SQL } from 'drizzle-orm';
import { rowsOf, timeText } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { mineIn, otherIn, shownName, withMe, type Me } from './names.js';
import { unreadIn } from './notice.js';
import { type CourseRoles, mayWriteTo } from './reach.js';

interface Page {
  after?: { at: string; id: string };
  limit: number;
}
export interface ConversationRow {
  id: string;
  person: { id: string; name: string | null };
  /** Null when the newest message was deleted. */
  text: string | null;
  mine: boolean;
  at: string;
  unread: boolean;
}
export interface MessageRow {
  id: string;
  mine: boolean;
  text: string | null;
  at: string;
}
export interface ConversationHead {
  person: { id: string; name: string | null };
  /** False for every reason at once: the page can't say that the other one blocked me. */
  canWrite: boolean;
  /** I blocked the other one. */
  blocked: boolean;
}

const START = 120;
const before = (columns: SQL, { after }: Page): SQL =>
  after ? sql`and (${columns}) < (${after.at}::timestamptz, ${after.id}::uuid)` : sql``;
const person = sql`jsonb_build_object('id', u.id, 'name', ${shownName(sql`u`)})`;
const withOther = (me: Me): SQL => sql`message_conversations m
  join users u on u.organisation_id = m.organisation_id and u.id = ${otherIn(me.id)}`;

/** My conversations, the newest first, each with the beginning of its last message. */
export const myConversations = (db: Database, me: Me, page: Page): Promise<ConversationRow[]> =>
  rowsOf<ConversationRow>(
    db,
    sql`select m.id, ${person} as person, left(x.body, ${START}) as text,
        coalesce(x.sender_id = ${me.id}, false) as mine,
        ${timeText(sql`m.last_message_at`)} as at, ${unreadIn(me.id)} as unread
      from ${withOther(me)}
      left join lateral (select body, sender_id from messages
        where conversation_id = m.id and organisation_id = m.organisation_id
        order by created_at desc, id desc limit 1) x on true
      where ${withMe(me)} ${before(sql`m.last_message_at, m.id`, page)}
      order by m.last_message_at desc, m.id desc limit ${page.limit}`,
  );

/** One conversation of mine, its newest messages first. Undefined when I am not in it. */
export async function readConversation(
  db: Database,
  me: Me,
  { id, roles, page }: { id: string; roles: CourseRoles; page: Page },
): Promise<(ConversationHead & { messages: MessageRow[] }) | undefined> {
  const [head] = await rowsOf<ConversationHead>(
    db,
    sql`select ${person} as person, ${mayWriteTo(me, roles)} as "canWrite",
        ${mineIn(me.id, 'blocked_at')} is not null as blocked
      from ${withOther(me)} where m.id = ${id} and ${withMe(me)}`,
  );
  if ((head as typeof head | undefined) === undefined) {
    return undefined;
  }
  const messages = await rowsOf<MessageRow>(
    db,
    sql`select x.id, x.sender_id = ${me.id} as mine, x.body as text,
        ${timeText(sql`x.created_at`)} as at
      from messages x where x.conversation_id = ${id} and x.organisation_id = ${me.organisationId}
        ${before(sql`x.created_at, x.id`, page)}
      order by x.created_at desc, x.id desc limit ${page.limit}`,
  );
  return { ...head, messages };
}
