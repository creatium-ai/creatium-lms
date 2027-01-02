import * as schema from '../schema.js';
import { columns, type MovedTable } from './types.js';

/** What people wrote to each other. Notices name a conversation, so these go first. */
export const MESSAGE_TABLES: readonly MovedTable[] = [
  {
    table: schema.messageSettings,
    moves: columns('organisation_id enabled version'),
  },
  {
    table: schema.messageOptOuts,
    moves: columns('user_id organisation_id created_at'),
  },
  {
    table: schema.messageConversations,
    moves: columns(
      `id organisation_id first_user_id second_user_id started_by_first first_read_at
       second_read_at first_blocked_at second_blocked_at last_message_at created_at`,
    ),
  },
  {
    table: schema.messages,
    moves: columns('id organisation_id conversation_id sender_id body created_at deleted_at'),
  },
  {
    table: schema.messageReports,
    moves: columns('id organisation_id message_id reporter_id lines created_at'),
  },
];
