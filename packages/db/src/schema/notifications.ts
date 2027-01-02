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
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { communityPosts } from './community.js';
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

/** What a notice of something written belongs to: it goes with the conversation or the post. */
const aboutTalk = (
  t: Record<'organisationId' | 'conversationId' | 'communityPostId', AnyPgColumn>,
) => [
  foreignKey({
    name: 'notifications_conversation_company_fk',
    columns: [t.conversationId, t.organisationId],
    foreignColumns: [messageConversations.id, messageConversations.organisationId],
  }).onDelete(cascade),
  foreignKey({
    name: 'notifications_community_company_fk',
    columns: [t.communityPostId, t.organisationId],
    foreignColumns: [communityPosts.id, communityPosts.organisationId],
  }).onDelete(cascade),
  index('notifications_conversation')
    .on(t.conversationId)
    .where(sql`${t.conversationId} is not null`),
  uniqueIndex('notifications_community')
    .on(t.communityPostId)
    .where(sql`${t.communityPostId} is not null`),
];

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
    /** New replies to this post. There is one for a post, and each person who follows it has a receipt. */
    communityPostId: uuid('community_post_id'),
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
    ...aboutTalk(t),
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
