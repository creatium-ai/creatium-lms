import { randomUUID } from 'node:crypto';
import { communityPosts, communityReports, communitySettings } from '../schema.js';
import { type TestDb } from './test-db.js';

/** Gives a company Community. */
export const turnCommunityOn = (db: TestDb, organisationId: string) =>
  db.insert(communitySettings).values({ organisationId, enabled: true, version: 1 });

type Row = typeof communityPosts.$inferInsert;
type Made = Omit<Row, 'id' | 'organisationId'> & { id?: string };

/** One post, or one reply when it has a `parentId`. Answers its id. */
export async function seedCommunityPost(
  db: TestDb,
  organisationId: string,
  { id = randomUUID(), ...given }: Made = {},
): Promise<string> {
  const words = {
    title: given.parentId ? null : 'Where do we keep flour?',
    body: 'In the cellar.',
  };
  await db.insert(communityPosts).values({ id, organisationId, ...words, ...given });
  return id;
}

/** A post of each of two people, a reply, a report, and a notice, in a company that has Community. */
export async function seedCommunity(db: TestDb, org: string, me: string, other: string) {
  await turnCommunityOn(db, org);
  const ownPost = await seedCommunityPost(db, org, { authorId: me });
  const post = await seedCommunityPost(db, org, {
    authorId: other,
    title: 'Who has a rye recipe?',
  });
  const ownReply = await seedCommunityPost(db, org, { parentId: post, authorId: me });
  const report = { organisationId: org, postId: post, reporterId: me };
  await db.insert(communityReports).values(report);
  return { ownPost, post, ownReply };
}
