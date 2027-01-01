import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { messageConversations } from './messages.js';
import { organisations } from './organisations.js';
import { orgUnits } from './org-units.js';
import { users } from './people.js';

const at = (name: string) => timestamp(name, { withTimezone: true });
const cascade = 'cascade';
const company = () =>
  uuid('organisation_id')
    .notNull()
    .references(() => organisations.id, { onDelete: cascade });
const unlink = 'set null';

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    audience: text('audience', {
      enum: ['everyone', 'team', 'course', 'people', 'group'],
    }).notNull(),
    audienceName: text('audience_name').notNull(),
    teamId: uuid('team_id'),
    audienceCourseId: uuid('audience_course_id'),
    courseId: uuid('course_id'),
    sendAt: at('send_at').notNull().defaultNow(),
    sentAt: at('sent_at'),
    reminder: boolean('reminder').notNull().default(false),
    reminded: boolean('reminded').notNull().default(false),
    /** Sent by the LMS itself about one course. Not in the list of what admins sent. */
    automatic: boolean('automatic').notNull().default(false),
    /** Set for the notice of a new message between two people. Admins never see those. */
    conversationId: uuid('conversation_id'),
  },
  (t) => [
    unique('notifications_company').on(t.id, t.organisationId),
    // The migration clears only the reference, keeping the company and audience kind.
    foreignKey({
      name: 'notifications_team_company_fk',
      columns: [t.teamId, t.organisationId],
      foreignColumns: [orgUnits.id, orgUnits.organisationId],
    }).onDelete(unlink),
    foreignKey({
      name: 'notifications_audience_company_fk',
      columns: [t.audienceCourseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(unlink),
    foreignKey({
      name: 'notifications_course_company_fk',
      columns: [t.courseId, t.organisationId],
      foreignColumns: [courses.id, courses.organisationId],
    }).onDelete(unlink),
    foreignKey({
      name: 'notifications_conversation_company_fk',
      columns: [t.conversationId, t.organisationId],
      foreignColumns: [messageConversations.id, messageConversations.organisationId],
    }).onDelete(cascade),
    check(
      'notifications_audience',
      sql`${t.audience} in ('everyone','team','course','people','group')`,
    ),
    check('notifications_title', sql`char_length(${t.title}) between 1 and 80`),
    check('notifications_message', sql`char_length(${t.message}) between 1 and 300`),
    index('notifications_list').on(t.organisationId, t.sendAt, t.id),
    index('notifications_due')
      .on(t.sendAt, t.id)
      .where(sql`${t.sentAt} is null`),
    index('notifications_team').on(t.teamId),
    index('notifications_audience_course').on(t.audienceCourseId),
    index('notifications_course').on(t.courseId),
    index('notifications_conversation')
      .on(t.conversationId)
      .where(sql`${t.conversationId} is not null`),
  ],
);

export const notificationReceipts = pgTable(
  'notification_receipts',
  {
    organisationId: company(),
    notificationId: uuid('notification_id').notNull(),
    userId: uuid('user_id').notNull(),
    sentAt: at('sent_at').notNull().defaultNow(),
    openedAt: at('opened_at'),
    pushedAt: at('pushed_at'),
  },
  (t) => [
    primaryKey({ columns: [t.notificationId, t.userId] }),
    foreignKey({
      name: 'notification_receipts_notification_company_fk',
      columns: [t.notificationId, t.organisationId],
      foreignColumns: [notifications.id, notifications.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'notification_receipts_user_company_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('notification_receipts_list').on(t.organisationId, t.userId, t.sentAt, t.notificationId),
    index('notification_receipts_unopened')
      .on(t.organisationId, t.userId)
      .where(sql`${t.openedAt} is null`),
    index('notification_receipts_pending_push')
      .on(t.sentAt, t.userId)
      .where(sql`${t.openedAt} is null and ${t.pushedAt} is null`),
    index('notification_receipts_last_push')
      .on(t.userId, t.pushedAt)
      .where(sql`${t.pushedAt} is not null`),
  ],
);

export const pushDevices = pgTable(
  'push_devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    userId: uuid('user_id').notNull(),
    token: text('token').notNull(),
    keyHash: text('key_hash').notNull(),
    platform: text('platform', { enum: ['android', 'ios'] }).notNull(),
    timeZone: text('time_zone').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    seenAt: at('seen_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'push_devices_user_company_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    check('push_devices_platform', sql`${t.platform} in ('android', 'ios')`),
    check('push_devices_token_length', sql`length(${t.token}) between 1 and 4096`),
    // A 4096 byte token can exceed the size of a Postgres index entry.
    uniqueIndex('push_devices_token').on(sql`md5(${t.token})`),
    index('push_devices_owner').on(t.organisationId, t.userId, t.seenAt),
  ],
);

export const notificationGroups = pgTable(
  'notification_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organisationId: company(),
    name: text('name').notNull(),
  },
  (t) => [
    unique('notification_groups_company').on(t.id, t.organisationId),
    uniqueIndex('notification_groups_name').on(t.organisationId, sql`lower(${t.name})`),
    check('notification_groups_length', sql`char_length(btrim(${t.name})) between 1 and 60`),
  ],
);
const membership = () => ({
  organisationId: company(),
  userId: uuid('user_id').notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
});
export const notificationGroupMembers = pgTable(
  'notification_group_members',
  {
    ...membership(),
    groupId: uuid('group_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId] }),
    foreignKey({
      name: 'notice_group_fk',
      columns: [t.groupId, t.organisationId],
      foreignColumns: [notificationGroups.id, notificationGroups.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'notice_group_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('notice_group_user').on(t.userId),
  ],
);
export const notificationPeople = pgTable(
  'notification_people',
  {
    ...membership(),
    notificationId: uuid('notification_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.notificationId, t.userId] }),
    foreignKey({
      name: 'notice_notification_fk',
      columns: [t.notificationId, t.organisationId],
      foreignColumns: [notifications.id, notifications.organisationId],
    }).onDelete(cascade),
    foreignKey({
      name: 'notice_notification_user_fk',
      columns: [t.userId, t.organisationId],
      foreignColumns: [users.id, users.organisationId],
    }).onDelete(cascade),
    index('notice_notification_user').on(t.userId),
  ],
);
