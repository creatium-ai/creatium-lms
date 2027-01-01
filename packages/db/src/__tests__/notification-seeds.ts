import { randomUUID } from 'node:crypto';
import {
  mutedNotices,
  notificationGroupMembers,
  notificationGroups,
  notificationPeople,
  notificationReceipts,
  notifications,
  pushDevices,
} from '../schema.js';
import { type TestDb } from './test-db.js';

let number = 0;

async function seedPhone(db: TestDb, organisationId: string, userId: string, createdAt: Date) {
  await db.insert(pushDevices).values({
    organisationId,
    userId,
    token: 'phone-' + userId,
    keyHash: 'a'.repeat(64),
    platform: 'ios',
    timeZone: 'Asia/Tokyo',
    createdAt,
  });
}

export async function seedInbox(
  db: TestDb,
  organisationId: string,
  userId: string,
  courseId: string,
) {
  const name = 'North crew ' + ++number;
  const { opened, unread, sentAt, openedAt, later } = await seedMessages(
    db,
    organisationId,
    courseId,
    name,
  );
  await seedPhone(db, organisationId, userId, sentAt);
  const off = { notice: 'message', channel: 'phone', createdAt: sentAt } as const;
  await db.insert(mutedNotices).values({ organisationId, userId, ...off });
  const [group] = await db.insert(notificationGroups).values({ organisationId, name }).returning();
  await db.insert(notificationGroupMembers).values({ organisationId, userId, groupId: group.id });
  await db.insert(notificationPeople).values({ organisationId, userId, notificationId: opened });
  await db.insert(notificationReceipts).values([
    { organisationId, notificationId: opened, userId, sentAt, openedAt },
    { organisationId, notificationId: unread, userId, sentAt: later },
  ]);
}

async function seedMessages(db: TestDb, organisationId: string, courseId: string, name: string) {
  const common = {
    organisationId,
    courseId,
    audience: 'everyone',
    audienceName: 'Everyone',
  } as const;
  const sentAt = new Date('2026-01-01T09:00:00Z');
  const openedAt = new Date('2026-01-01T09:15:00Z');
  const later = new Date('2026-01-02T09:00:00Z');
  const opened = randomUUID();
  const unread = randomUUID();
  await db.insert(notifications).values([
    {
      ...common,
      id: opened,
      audience: 'group',
      audienceName: name,
      title: 'Welcome',
      message: 'Hello',
      sendAt: sentAt,
      sentAt,
    },
    { ...common, id: unread, title: 'News', message: 'New lesson', sendAt: later, sentAt: later },
    {
      ...common,
      title: 'Scheduled',
      message: 'Check your progress',
      audience: 'course',
      audienceName: 'Course learners',
      audienceCourseId: courseId,
      sendAt: new Date(Date.now() + 86_400_000),
    },
  ]);

  return { opened, unread, sentAt, openedAt, later };
}
