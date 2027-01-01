import 'server-only';
import {
  ConversationMessages,
  Conversations,
  MessagePeople,
  MessagePlaces,
  MessageReports,
  MessageSettings,
  SentMessage,
  WritablePerson,
  type SendMessageBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi } from './admin-call';
import { callApi } from './call';

const MINE = '/me/messages';
const ADMIN = '/admin/messages';
const REPORTS = `${ADMIN}/reports`;
const GET = 'GET';
const POST = 'POST';
const PUT = 'PUT';
const DELETE = 'DELETE';
const nothing = z.null();
const one = (id: string): string => `${MINE}/${encodeURIComponent(id)}`;
const message = (id: string, messageId: string): string =>
  `${one(id)}/messages/${encodeURIComponent(messageId)}`;

export const myConversations = (cursor?: string) =>
  callApi({ method: GET, path: MINE, query: { cursor }, shape: Conversations });
export const readConversation = (id: string, cursor?: string) =>
  callApi({ method: GET, path: one(id), query: { cursor }, shape: ConversationMessages });

export const messagePlaces = () =>
  callApi({ method: GET, path: `${MINE}/places`, shape: MessagePlaces });
/** Of one of my courses. Without one, of my team. */
export const messagePeople = (query: { courseId?: string; search?: string }) =>
  callApi({ method: GET, path: `${MINE}/people`, query, shape: MessagePeople });
export const messagePerson = (id: string) =>
  callApi({
    method: GET,
    path: `${MINE}/people/${encodeURIComponent(id)}`,
    shape: WritablePerson,
  });

export const sendMessage = (body: SendMessageBody) =>
  callApi({ method: POST, path: MINE, body, shape: SentMessage });
export const setMyMessages = (on: boolean) =>
  callApi({ method: PUT, path: `${MINE}/mine`, body: { on }, shape: nothing });
export const markConversationRead = (id: string, messageId: string) =>
  callApi({ method: PUT, path: `${one(id)}/read`, body: { messageId }, shape: nothing });
export const blockPerson = (id: string, blocked: boolean) =>
  callApi({ method: PUT, path: `${one(id)}/blocked`, body: { blocked }, shape: nothing });
export const deleteMessage = (id: string, messageId: string) =>
  callApi({ method: DELETE, path: message(id, messageId), shape: nothing });
export const reportMessage = (id: string, messageId: string) =>
  callApi({ method: POST, path: `${message(id, messageId)}/report`, shape: nothing });

export const fetchMessageSettings = () => callAdminApi({ path: ADMIN, shape: MessageSettings });
export const changeMessageSettings = (body: { enabled: boolean; version: number }) =>
  callAdminApi({ method: PUT, path: ADMIN, body, shape: MessageSettings });
export const fetchMessageReports = () => callAdminApi({ path: REPORTS, shape: MessageReports });
export const closeMessageReport = (id: string) =>
  callAdminApi({
    method: DELETE,
    path: `${REPORTS}/${encodeURIComponent(id)}`,
    shape: nothing,
  });
