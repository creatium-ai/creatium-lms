import { schema as s } from '@open-lms/db';
import { at, each, idOf, idsOf, nameOf } from './alike.js';
import { type ListedCompany } from './company.js';

/** Sent to everyone, and the learner opened every second one. */
export async function seedNotifications(db: ListedCompany['world']['db'], company: ListedCompany) {
  const { organisationId, learner } = company;
  // The directory fixture invites half its people. Keep two full pages active here.
  await db.insert(s.users).values(
    each((i) => ({
      organisationId,
      email: `picker${i}@example.test`,
      status: 'active' as const,
      displayName: 'Picker ' + i,
    })),
  );
  const rows = each((i) => ({
    id: idOf(i),
    organisationId,
    title: nameOf(i).slice(0, 80),
    message: 'Practice for every day',
    audience: 'everyone' as const,
    audienceName: 'Everyone',
    sendAt: at(i),
    sentAt: at(i),
  }));
  await db.insert(s.notifications).values(rows);
  company.rows.notifications.push(...idsOf(rows));
  const received = rows.map(({ id: notificationId, sentAt }, i) => ({
    organisationId,
    notificationId,
    userId: learner.id,
    sentAt,
    openedAt: i % 2 === 0 ? sentAt : null,
  }));
  await db.insert(s.notificationReceipts).values(received);
}
