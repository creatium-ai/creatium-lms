import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { organisations } from './organisations.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });
const cascade = 'cascade';
const company = () =>
  uuid('organisation_id')
    .notNull()
    .references(() => organisations.id, { onDelete: cascade });

/** Whether the people of a company can write to each other. No row: they can't. */
export const messageSettings = pgTable('message_settings', {
  organisationId: uuid('organisation_id')
    .primaryKey()
    .references(() => organisations.id, { onDelete: cascade }),
  enabled: boolean('enabled').notNull(),
  /** One more after each change: a save from an older one is refused. */
  version: integer('version').notNull(),
});

/** Somebody who turned messages off for themselves. Without a row they are on. */
export const messageOptOuts = pgTable(
  'message_opt_outs',
  {
    userId: uuid('user_id').primaryKey(),
    organisationId: company(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'message_opt_outs_person',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('message_opt_outs_of_company').on(t.organisationId),
  ],
);

/**
 * What two people write to each other: one row for a pair, with the smaller id first. It goes, with
 * every message in it, as soon as one of the two is deleted.
 */
export const messageConversations = pgTable(
  'message_conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    firstUserId: uuid('first_user_id').notNull(),
    secondUserId: uuid('second_user_id').notNull(),
    /** Who wrote first. It counts toward how many people one person can write to in a day. */
    startedByFirst: boolean('started_by_first').notNull(),
    /** The time of the newest message each has seen. */
    firstReadAt: at('first_read_at'),
    secondReadAt: at('second_read_at'),
    /** Set while that person blocks the other one. */
    firstBlockedAt: at('first_blocked_at'),
    secondBlockedAt: at('second_blocked_at'),
    lastMessageAt: at('last_message_at').notNull().defaultNow(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('message_conversations_company').on(t.id, t.organisationId),
    unique('message_conversations_pair').on(t.organisationId, t.firstUserId, t.secondUserId),
    check('message_conversations_order', sql`${t.firstUserId} < ${t.secondUserId}`),
    foreignKey({
      name: 'message_conversations_first_person',
      columns: [t.firstUserId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'message_conversations_second_person',
      columns: [t.secondUserId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('message_conversations_first').on(t.firstUserId, t.lastMessageAt, t.id),
    index('message_conversations_second').on(t.secondUserId, t.lastMessageAt, t.id),
  ],
);

/** One message. Deleting it empties it: the row stays, so the limits still count it. */
export const messages = pgTable(
  'messages',
  {
    /** Made by the sender, so sending again after a lost answer adds nothing. */
    id: uuid('id').primaryKey(),
    organisationId: company(),
    conversationId: uuid('conversation_id').notNull(),
    senderId: uuid('sender_id').notNull(),
    body: text('body'),
    createdAt: at('created_at').notNull().defaultNow(),
    deletedAt: at('deleted_at'),
  },
  (t) => [
    unique('messages_company').on(t.id, t.organisationId),
    foreignKey({
      name: 'messages_conversation',
      columns: [t.conversationId, t.organisationId],
      foreignColumns: [messageConversations.id, messageConversations.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'messages_sender',
      columns: [t.senderId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('messages_of_conversation').on(t.conversationId, t.createdAt, t.id),
    index('messages_of_sender').on(t.senderId, t.createdAt),
    index('messages_of_company').on(t.organisationId),
    check('messages_body', sql`char_length(${t.body}) between 1 and 2000`),
    check('messages_deleted', sql`(${t.deletedAt} is null) = (${t.body} is not null)`),
  ],
);

/** A line of a report. The last one is the message that was reported. */
export interface ReportedLine {
  /** Written by the person who reports. */
  byReporter: boolean;
  text: string;
  at: string;
}

/**
 * A message somebody reported, with the few before it. It is a copy: an admin reads this and never
 * the conversation, and the sender can't take it back by deleting the message.
 */
export const messageReports = pgTable(
  'message_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    messageId: uuid('message_id').notNull(),
    reporterId: uuid('reporter_id').notNull(),
    lines: jsonb('lines').$type<ReportedLine[]>().notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('message_reports_once').on(t.messageId, t.reporterId),
    foreignKey({
      name: 'message_reports_message',
      columns: [t.messageId, t.organisationId],
      foreignColumns: [messages.id, messages.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'message_reports_reporter',
      columns: [t.reporterId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('message_reports_of_reporter').on(t.reporterId, t.createdAt),
    index('message_reports_list').on(t.organisationId, t.createdAt, t.id),
  ],
);
