import { randomUUID } from 'node:crypto';
import { notificationReceipts, notifications } from '../schema.js';
import { type TestDb } from './test-db.js';

export async function seedInbox(
  db: TestDb,
  organisationId: string,
  userId: string,
  courseId: string,
) {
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
    { ...common, id: opened, title: 'Welcome', message: 'Hello', sendAt: sentAt, sentAt },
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
  await db.insert(notificationReceipts).values([
    { organisationId, notificationId: opened, userId, sentAt, openedAt },
    { organisationId, notificationId: unread, userId, sentAt: later },
  ]);
}
