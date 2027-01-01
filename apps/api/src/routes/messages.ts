import {
  BlockPersonBody,
  ConversationMessages,
  ConversationParams,
  Conversations,
  isCursorTime,
  MessageParams,
  MessagesQuery,
  MyMessagesBody,
  ReadMessagesBody,
  SendMessageBody,
  SentMessage,
} from '@open-lms/contracts';
import {
  blockOther,
  deleteMyMessage,
  myConversations,
  readConversation,
  readUpTo,
  reportMessage,
  sendMessage,
  setMyMessages,
  type Database,
  type SendRefusal,
} from '@open-lms/db';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { decodeCursor, encodeCursor } from '../http/cursor.js';
import { type Api } from '../http/route.js';
import {
  courseRoles,
  noSuchConversation,
  noSuchPerson,
  requireMessages,
} from './message-access.js';
import { registerMessageAdmin } from './message-admin.js';
import { registerMessagePeople } from './message-people.js';

type UseDb = () => Database;

const MINE = '/me/messages';
const ONE = `${MINE}/:id`;
const MESSAGE = `${ONE}/messages/:messageId`;
const access = 'signed-in';
const NOT_FOUND = 'not_found';
const LIMITED = 'too_many_requests';
const none = { response: z.undefined(), status: 204 } as const;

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
  limit: () => new ApiError(LIMITED, 'You sent many messages. Try again later.'),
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
    errors: [NOT_FOUND, 'conflict', LIMITED],
    handler: async ({ principal, body }) => {
      const sent = await sendMessage(db(), principal, courseRoles(principal), body);
      if (!sent.ok) {
        throw SEND_REFUSED[sent.refused]();
      }
      return sent.message;
    },
  });
}

function registerDeleting(api: Api, db: UseDb): void {
  api.route({
    method: 'delete',
    path: MESSAGE,
    access,
    params: MessageParams,
    ...none,
    errors: [NOT_FOUND],
    handler: async ({ principal, params }) => {
      await requireMessages(db(), principal);
      const given = { conversationId: params.id, messageId: params.messageId };
      if (!(await deleteMyMessage(db(), principal, given))) {
        throw noSuchConversation();
      }
      return undefined;
    },
  });
}

function registerReporting(api: Api, db: UseDb): void {
  /** Shows this message, and the few before it, to the admins. */
  api.route({
    method: 'post',
    path: `${MESSAGE}/report`,
    access,
    params: MessageParams,
    ...none,
    errors: [NOT_FOUND, LIMITED],
    handler: async ({ principal, params }) => {
      await requireMessages(db(), principal);
      const given = { conversationId: params.id, messageId: params.messageId };
      const outcome = await reportMessage(db(), principal, given);
      if (outcome !== 'reported') {
        throw outcome === 'limit' ? SEND_REFUSED.limit() : noSuchConversation();
      }
      return undefined;
    },
  });
}

function registerMarks(api: Api, db: UseDb): void {
  /** Turns messages on or off for the caller alone. */
  api.route({
    method: 'put',
    path: `${MINE}/mine`,
    access,
    body: MyMessagesBody,
    ...none,
    errors: [NOT_FOUND],
    handler: async ({ principal, body }) => {
      await requireMessages(db(), principal);
      await setMyMessages(db(), principal, body.on);
      return undefined;
    },
  });

  api.route({
    method: 'put',
    path: `${ONE}/read`,
    access,
    params: ConversationParams,
    body: ReadMessagesBody,
    ...none,
    errors: [NOT_FOUND],
    handler: async ({ principal, params, body }) => {
      await requireMessages(db(), principal);
      const given = { conversationId: params.id, messageId: body.messageId };
      if (!(await readUpTo(db(), principal, given))) {
        throw noSuchConversation();
      }
      return undefined;
    },
  });
}

function registerBlocking(api: Api, db: UseDb): void {
  api.route({
    method: 'put',
    path: `${ONE}/blocked`,
    access,
    params: ConversationParams,
    body: BlockPersonBody,
    ...none,
    errors: [NOT_FOUND],
    handler: async ({ principal, params, body }) => {
      await requireMessages(db(), principal);
      const given = { conversationId: params.id, blocked: body.blocked };
      if (!(await blockOther(db(), principal, given))) {
        throw noSuchConversation();
      }
      return undefined;
    },
  });
}

/** Messages between two people of a company. No assistant has a tool for any of it. */
export function registerMessageRoutes(api: Api, db: UseDb): void {
  // Before the conversations: `people` and `places` are no ids.
  registerMessagePeople(api, db);
  registerReads(api, db);
  registerWrites(api, db);
  registerDeleting(api, db);
  registerReporting(api, db);
  registerMarks(api, db);
  registerBlocking(api, db);
  registerMessageAdmin(api, db);
}
