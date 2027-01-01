import { schema as s } from '@open-lms/db';
import { turnMessagesOn } from '@open-lms/db/testing';
import { at, each, nameOf } from './alike.js';
import { type ListedCompany } from './company.js';

const NEWEST = new Date('2026-12-31T09:00:00Z');

/** The learner wrote to everybody, and hundreds of messages to the first. Many have one time. */
export async function seedMessageLists(
  db: ListedCompany['world']['db'],
  {
    organisationId,
    learner,
    people,
  }: { organisationId: string; learner: string; people: string[] },
): Promise<string> {
  await turnMessagesOn(db, organisationId);
  const pairs = people.map((other, i) => {
    const [firstUserId, secondUserId] = [learner, other].toSorted();
    const startedByFirst = firstUserId === learner;
    const lastMessageAt = i === 0 ? NEWEST : at(i);
    return { organisationId, firstUserId, secondUserId, startedByFirst, lastMessageAt };
  });
  const [long] = await db
    .insert(s.messageConversations)
    .values(pairs)
    .returning({ id: s.messageConversations.id });
  await db.insert(s.messages).values(
    each((i) => ({
      id: crypto.randomUUID(),
      organisationId,
      conversationId: long.id,
      senderId: i % 2 === 0 ? learner : people[0],
      body: nameOf(i),
      createdAt: at(i),
    })),
  );
  return long.id;
}
