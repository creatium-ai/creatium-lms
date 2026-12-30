import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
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
    audience: text('audience', { enum: ['everyone', 'team', 'course'] }).notNull(),
    audienceName: text('audience_name').notNull(),
    teamId: uuid('team_id'),
    audienceCourseId: uuid('audience_course_id'),
    courseId: uuid('course_id'),
    sendAt: at('send_at').notNull().defaultNow(),
    sentAt: at('sent_at'),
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
    check('notifications_audience', sql`${t.audience} in ('everyone','team','course')`),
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
  ],
);
