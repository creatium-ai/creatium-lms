import {
  BlockPersonBody,
  ConversationParams,
  MessageParams,
  MyMessagesBody,
  ReadMessagesBody,
} from '@open-lms/contracts';
import {
  blockOther,
  deleteMyMessage,
  readUpTo,
  reportMessage,
  setMyMessages,
  type Database,
} from '@open-lms/db';
import { z } from 'zod';
import { type Api } from '../http/route.js';
import {
  MINE,
  noSuchConversation,
  ONE,
  requireMessages,
  tooManyMessages,
} from './message-access.js';

type UseDb = () => Database;

const MESSAGE = `${ONE}/messages/:messageId`;
const access = 'signed-in';
const NOT_FOUND = 'not_found';
const none = { response: z.undefined(), status: 204 } as const;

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
    errors: [NOT_FOUND, 'too_many_requests'],
    handler: async ({ principal, params }) => {
      await requireMessages(db(), principal);
      const given = { conversationId: params.id, messageId: params.messageId };
      const outcome = await reportMessage(db(), principal, given);
      if (outcome !== 'reported') {
        throw outcome === 'limit' ? tooManyMessages() : noSuchConversation();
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

/** What somebody changes in their own messages without writing: each answers with nothing. */
export function registerMessageChanges(api: Api, db: UseDb): void {
  registerDeleting(api, db);
  registerReporting(api, db);
  registerMarks(api, db);
  registerBlocking(api, db);
}
