import { randomUUID } from 'node:crypto';
import { messageConversations, messages, messageSettings } from '../schema.js';
import { type TestDb } from './test-db.js';

const START = Date.parse('2026-12-01T09:00:00Z');
const MINUTE = 60_000;

/** Lets the people of a company write to each other. */
export const turnMessagesOn = (db: TestDb, organisationId: string) =>
  db.insert(messageSettings).values({ organisationId, enabled: true, version: 1 });

/** What two people wrote, a minute apart: each line says who of them, and what. */
export async function seedConversation(
  db: TestDb,
  organisationId: string,
  lines: readonly (readonly [from: string, to: string, text: string])[],
): Promise<{ id: string; messageIds: string[] }> {
  const [from, to] = lines[0];
  const [firstUserId, secondUserId] = from < to ? [from, to] : [to, from];
  const at = (place: number) => new Date(START + place * MINUTE);
  const [{ id }] = await db
    .insert(messageConversations)
    .values({
      organisationId,
      firstUserId,
      secondUserId,
      startedByFirst: firstUserId === from,
      createdAt: at(0),
      lastMessageAt: at(lines.length - 1),
    })
    .returning();
  const rows = lines.map(([senderId, , body], place) => ({
    ...{ id: randomUUID(), organisationId, conversationId: id },
    ...{ senderId, body, createdAt: at(place) },
  }));
  await db.insert(messages).values(rows);
  return { id, messageIds: rows.map((row) => row.id) };
}
