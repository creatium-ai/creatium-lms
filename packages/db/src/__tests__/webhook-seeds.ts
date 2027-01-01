import { randomUUID } from 'node:crypto';
import * as schema from '../schema.js';
import { type TestDb } from './test-db.js';

/** An address that is told, and one message to it. */
export async function seedWebhook(
  db: TestDb,
  organisationId: string,
  about: { userId: string; courseId: string },
): Promise<void> {
  const [{ id: webhookId }] = await db
    .insert(schema.webhooks)
    .values({
      organisationId,
      url: `https://hooks.example.test/${randomUUID()}`,
      events: ['course.completed'],
      sealedSecret: 'sealed',
      sealedWith: 'k1',
    })
    .returning();
  await db.insert(schema.webhookSubjects).values({ ...about, organisationId, webhookId });
  await db.insert(schema.webhookDeliveries).values({
    ...{ organisationId, webhookId, ...about },
    ...{ event: 'course.completed', courseTitle: 'Real course', happenedAt: new Date() },
  });
}
