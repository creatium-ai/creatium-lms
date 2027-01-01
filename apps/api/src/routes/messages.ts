import {
  ConversationMessages,
  ConversationParams,
  Conversations,
  isCursorTime,
  MessagesQuery,
  SendMessageBody,
  SentMessage,
} from '@open-lms/contracts';
import {
  myConversations,
  readConversation,
  sendMessage,
  type Database,
  type SendRefusal,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { type Api } from '../http/route.js';
import {
  courseRoles,
  MINE,
  noSuchConversation,
  noSuchPerson,
  ONE,
  requireMessages,
  tooManyMessages,
} from './message-access.js';
import { registerMessageAdmin } from './message-admin.js';
import { registerMessageChanges } from './message-changes.js';
import { registerMessagePeople } from './message-people.js';

type UseDb = () => Database;

const access = 'signed-in';
const NOT_FOUND = 'not_found';

const Cursor = z.strictObject({ at: z.string().refine(isCursorTime), id: z.guid() });
const page = ({ limit, cursor }: MessagesQuery) => ({
  limit: limit + 1,
  after: decodeCursor(Cursor, cursor),
});
function answer<T extends { id: string; at: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > limit ? encodeCursor({ at: last.at, id: last.id }) : null;
  return { items, nextCursor };
}

const SEND_REFUSED: Readonly<Record<SendRefusal, () => ApiError>> = {
  unreachable: noSuchPerson,
  limit: tooManyMessages,
  used_id: () => new ApiError('conflict', 'This message was sent before, with other words'),
};

function registerReads(api: Api, db: UseDb): void {
  /** Only the caller's own conversations, in whatever role they ask. */
  api.route({
    method: 'get',
    path: MINE,
    access,
    query: MessagesQuery,
    response: Conversations,
    errors: [NOT_FOUND],
    handler: async ({ principal, query }) => {
      const { off } = await requireMessages(db(), principal);
      const rows = await myConversations(db(), principal, page(query));
      return { off, ...answer(rows, query.limit) };
    },
  });

  api.route({
    method: 'get',
    path: ONE,
    access,
    params: ConversationParams,
    query: MessagesQuery,
    response: ConversationMessages,
    errors: [NOT_FOUND],
    handler: async ({ principal, params, query }) => {
      await requireMessages(db(), principal);
      const ask = { id: params.id, roles: courseRoles(principal), page: page(query) };
      const found = await readConversation(db(), principal, ask);
      if (!found) {
        throw noSuchConversation();
      }
      const { messages, ...head } = found;
      return { ...head, ...answer(messages, query.limit) };
    },
  });
}

function registerWrites(api: Api, db: UseDb): void {
  /** Who may write to whom is asked again for every message, in the change itself. */
  api.route({
    method: 'post',
    path: MINE,
    access,
    body: SendMessageBody,
    response: SentMessage,
    status: 201,
    errors: [NOT_FOUND, 'conflict', 'too_many_requests'],
    handler: async ({ principal, body }) => {
      const sent = await sendMessage(db(), principal, courseRoles(principal), body);
      if (!sent.ok) {
        throw SEND_REFUSED[sent.refused]();
      }
      return sent.message;
    },
  });
}

/** Messages between two people of a company. No assistant has a tool for any of it. */
export function registerMessageRoutes(api: Api, db: UseDb): void {
  // Before the conversations: `people` and `places` are no ids.
  registerMessagePeople(api, db);
  registerReads(api, db);
  registerWrites(api, db);
  registerMessageChanges(api, db);
  registerMessageAdmin(api, db);
}
