import { schema as s } from '@open-lms/db';
import { turnCommunityOn } from '@open-lms/db/testing';
import { at, each, idOf, KEPT, nameOf } from './alike.js';
import { type ListedCompany } from './company.js';

type Db = ListedCompany['world']['db'];

/** Hundreds of posts, and as many replies to the one that is kept. Many have one time. */
export async function seedCommunityLists(
  db: Db,
  { organisationId, people }: { organisationId: string; people: string[] },
): Promise<string[]> {
  await turnCommunityOn(db, organisationId);
  const posts = each((i) => ({
    id: idOf(i),
    organisationId,
    authorId: people[i % people.length],
    title: nameOf(i).slice(0, 100),
    body: 'What do you think?',
    createdAt: at(i),
    lastActivityAt: at(i),
  }));
  await db.insert(s.communityPosts).values(posts);
  const kept = posts[KEPT].id;
  await db.insert(s.communityPosts).values(
    each((i) => ({
      id: crypto.randomUUID(),
      organisationId,
      parentId: kept,
      authorId: people[i % people.length],
      body: nameOf(i),
      createdAt: at(i),
    })),
  );
  return posts.map(({ id }) => id);
}
