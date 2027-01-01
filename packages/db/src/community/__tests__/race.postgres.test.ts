import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCommunityPost } from '../../__tests__/community-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { communityPosts } from '../../schema.js';
import {
  COMMUNITY_LIMITS,
  createCommunityPost,
  createCommunityReply,
  deleteCommunityPost,
  PINNED,
  pinCommunityPost,
} from '../index.js';
import { company, posted, RULES } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two at once in Community', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'community');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  const reply = (postId: string) => ({ id: crypto.randomUUID(), postId, text: 'Hello' });

  it('posts of one person never pass the limit together', async () => {
    const { ana } = await company(db);
    const many = Array.from({ length: COMMUNITY_LIMITS.inMinute + 5 }, () =>
      createCommunityPost(db, ana, { id: crypto.randomUUID(), title: 'Hi', text: 'Hi' }),
    );
    const written = (await Promise.all(many)).filter((one) => one === 'written');
    expect(written).toHaveLength(COMMUNITY_LIMITS.inMinute);
  });

  it('a reply sent while the post is deleted is not kept', async () => {
    const { organisationId, ana, ben } = await company(db);
    const postId = await posted(db, ana);
    const sent = await whileChanging(
      pg,
      (other) => deleteCommunityPost(partOf(other), ana, postId),
      () => createCommunityReply(db, ben, reply(postId)),
    );
    expect(sent).toBe('not_found');
    const ofCompany = eq(communityPosts.organisationId, organisationId);
    expect(await db.$count(communityPosts, ofCompany)).toBe(1);
  });

  it('pins never pass the limit together, and replies go on meanwhile', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const ids = await Promise.all(
      Array.from({ length: PINNED + 2 }, () => seedCommunityPost(db, organisationId)),
    );
    const pins = ids.map((id) => pinCommunityPost(db, admin, RULES, { id, pinned: true }));
    const replies = [ana, ben].map((me) => createCommunityReply(db, me, reply(ids[0])));
    expect((await Promise.all(pins)).filter((one) => one === 'done')).toHaveLength(PINNED);
    expect(await Promise.all(replies)).toEqual(['written', 'written']);
  });
});
