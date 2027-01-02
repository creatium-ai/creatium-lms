import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { constraintOf, openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { seedCommunityPost } from '../../__tests__/community-seeds.js';
import { communityPosts, users } from '../../schema.js';
import {
  COMMUNITY_LIMITS,
  createCommunityPost,
  createCommunityReply,
  deleteCommunityPost,
  editCommunityPost,
  listCommunityPosts,
  readCommunityPost,
  updateCommunitySettings,
} from '../index.js';
import { company, PAGE, posted, replied, RULES } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const everything = async (organisationId: string) =>
  JSON.stringify(
    await db.select().from(communityPosts).where(eq(communityPosts.organisationId, organisationId)),
  );

describe('the posts of a company', () => {
  it('come with who wrote them, how many replied, and the newest activity first', async () => {
    const { ana, ben } = await company(db);
    const first = await posted(db, ana, 'First');
    const second = await posted(db, ben, 'Second');
    await replied(db, ben, first);
    const list = await listCommunityPosts(db, ana, PAGE);
    expect(list).toMatchObject([
      { id: first, title: 'First', author: { name: 'Ana Ruiz' }, mine: true, replies: 1 },
      { id: second, title: 'Second', author: { name: 'Ben Ode' }, mine: false, replies: 0 },
    ]);
    const open = await readCommunityPost(db, ana, { id: first, ...PAGE });
    expect(open).toMatchObject({ text: 'Where is it?', edited: false, version: 1, closed: false });
    expect(open?.items).toMatchObject([{ text: 'In the cellar', mine: false }]);
  });

  it('are never seen by, or changed from, another company', async () => {
    const [{ ana }, { ana: stranger }] = [await company(db), await company(db)];
    const id = await posted(db, ana);
    expect(await listCommunityPosts(db, stranger, PAGE)).toEqual([]);
    expect(await readCommunityPost(db, stranger, { id, ...PAGE })).toBeUndefined();
    const reply = { id: crypto.randomUUID(), postId: id, text: 'Hello' };
    expect(await createCommunityReply(db, stranger, reply)).toBe('not_found');
    const edit = { id, text: 'Mine now', version: 1 };
    expect(await editCommunityPost(db, stranger, edit)).toBe('not_found');
    expect(await deleteCommunityPost(db, stranger, id)).toBe(false);
  });

  it('are found by the title, the text and the replies, and stop being found once deleted', async () => {
    const { ana, ben } = await company(db);
    const flour = await posted(db, ana, 'Flour', 'Rye or wheat');
    await posted(db, ana, 'Ovens', '100% hot');
    const reply = await replied(db, ben, flour, 'Ask the Café');
    const find = async (search: string) =>
      (await listCommunityPosts(db, ana, { ...PAGE, search })).map(({ title }) => title);
    expect(await find('FLOUR')).toEqual(['Flour']);
    expect(await find('wheat')).toEqual(['Flour']);
    expect(await find('cafe')).toEqual(['Flour']);
    expect(await find('100%')).toEqual(['Ovens']);
    expect(await find('1%t')).toEqual([]);
    await deleteCommunityPost(db, ben, reply);
    expect(await find('cafe')).toEqual([]);
    await deleteCommunityPost(db, ana, flour);
    expect(await find('wheat')).toEqual([]);
  });

  it('come a page at a time without one twice', async () => {
    const { organisationId, ana } = await company(db);
    const lastActivityAt = new Date('2026-12-01T09:00:00Z');
    for (let i = 0; i < 5; i += 1) {
      await seedCommunityPost(db, organisationId, { authorId: ana.id, lastActivityAt });
    }
    const first = await listCommunityPosts(db, ana, { limit: 3 });
    const last = first[2];
    const after = { at: last.activeAt, id: last.id };
    const rest = await listCommunityPosts(db, ana, { limit: 3, after });
    expect(new Set([...first, ...rest].map(({ id }) => id)).size).toBe(5);
  });

  it('are not there while Community is off, and come back with it', async () => {
    const { admin, ana } = await company(db);
    const id = await posted(db, ana);
    const change = (enabled: boolean, version: number) =>
      updateCommunitySettings(db, admin, RULES, { enabled, version });
    await change(false, 1);
    expect(await listCommunityPosts(db, ana, PAGE)).toEqual([]);
    const given = { id: crypto.randomUUID(), title: 'Late', text: 'Late' };
    expect(await createCommunityPost(db, ana, given)).toBe('not_found');
    expect(await deleteCommunityPost(db, ana, id)).toBe(false);
    await change(true, 2);
    expect(await listCommunityPosts(db, ana, PAGE)).toHaveLength(1);
  });
});

describe('who wrote something', () => {
  it('has no name without one, and is never shown by an email address', async () => {
    const { person } = await company(db);
    for (const name of [null, 'zoe@example.test']) {
      const me = await person(name);
      await posted(db, me);
      const [post] = await listCommunityPosts(db, me, PAGE);
      expect(post.author).toEqual({ name: null });
    }
  });

  it('is a former member once the person is gone, and the words stay', async () => {
    const { ana, ben } = await company(db);
    const id = await posted(db, ana);
    await replied(db, ana, id);
    await db.delete(users).where(eq(users.id, ana.id));
    const open = await readCommunityPost(db, ben, { id, ...PAGE });
    expect(open).toMatchObject({ author: null, mine: false, text: 'Where is it?' });
    expect(open?.items).toMatchObject([{ author: null, text: 'In the cellar' }]);
  });

  it('is a former member when the directory took them out', async () => {
    const { ana, ben } = await company(db);
    await posted(db, ana);
    await db.update(users).set({ scimDeletedAt: new Date() }).where(eq(users.id, ana.id));
    expect((await listCommunityPosts(db, ben, PAGE))[0].author).toBeNull();
  });

  it('can write nothing after being deactivated, and keeps the name on what is there', async () => {
    const { ana, ben } = await company(db);
    const postId = await posted(db, ana);
    await db
      .update(users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(users.id, ana.id));
    const reply = { id: crypto.randomUUID(), postId, text: 'Me again' };
    expect(await createCommunityReply(db, ana, reply)).toBe('not_found');
    expect((await listCommunityPosts(db, ben, PAGE))[0].author).toEqual({ name: 'Ana Ruiz' });
  });
});

describe('changing what one wrote', () => {
  it('says so, and is refused on an older text', async () => {
    const { ana, ben } = await company(db);
    const id = await posted(db, ana);
    const edit = { id, title: 'Rye flour?', text: 'Where?', version: 1 };
    expect(await editCommunityPost(db, ben, edit)).toBe('not_found');
    expect(await editCommunityPost(db, ana, edit)).toBe('saved');
    expect(await editCommunityPost(db, ana, edit)).toBe('saved');
    expect(await editCommunityPost(db, ana, { ...edit, text: 'Other' })).toBe('changed');
    const open = await readCommunityPost(db, ben, { id, ...PAGE });
    expect(open).toMatchObject({ title: 'Rye flour?', text: 'Where?', edited: true, version: 2 });
  });

  it('never gives a reply a title', async () => {
    const { ana } = await company(db);
    const id = await replied(db, ana, await posted(db, ana));
    const edit = { id, title: 'A title', text: 'Other', version: 1 };
    expect(await editCommunityPost(db, ana, edit)).toBe('saved');
    expect(await everything(ana.organisationId)).not.toContain('A title');
  });
});

describe('deleting', () => {
  it('a post leaves no word of it or of its replies', async () => {
    const { organisationId, ana, ben } = await company(db);
    const id = await posted(db, ana, 'Secret title', 'Secret text');
    const reply = await replied(db, ben, id, 'Secret reply');
    expect(await deleteCommunityPost(db, ben, id)).toBe(false);
    expect(await deleteCommunityPost(db, ana, id)).toBe(true);
    expect(await deleteCommunityPost(db, ana, id)).toBe(false);
    expect(await everything(organisationId)).not.toContain('Secret');
    expect(await readCommunityPost(db, ana, { id, ...PAGE })).toBeUndefined();
    const edit = { id: reply, text: 'Back', version: 1 };
    expect(await editCommunityPost(db, ben, edit)).toBe('not_found');
    const late = { id: crypto.randomUUID(), postId: id, text: 'Late' };
    expect(await createCommunityReply(db, ben, late)).toBe('not_found');
  });

  it('the newest reply puts the post back to where it was', async () => {
    const { ana, ben } = await company(db);
    const first = await posted(db, ana, 'First');
    await posted(db, ana, 'Second');
    const reply = await replied(db, ben, first);
    await deleteCommunityPost(db, ben, reply);
    const list = await listCommunityPosts(db, ana, PAGE);
    expect(list.map(({ title, replies }) => [title, replies])).toEqual([
      ['Second', 0],
      ['First', 0],
    ]);
  });
});

describe('writing', () => {
  it('the same again adds nothing, and other words under the id are refused', async () => {
    const { ana, ben } = await company(db);
    const given = { id: crypto.randomUUID(), title: 'Once', text: 'Once' };
    expect(await createCommunityPost(db, ana, given)).toBe('written');
    expect(await createCommunityPost(db, ana, given)).toBe('written');
    expect(await createCommunityPost(db, ana, { ...given, text: 'Twice' })).toBe('used_id');
    expect(await createCommunityPost(db, ben, given)).toBe('used_id');
    expect(await listCommunityPosts(db, ana, PAGE)).toHaveLength(1);
  });

  it('has one level of replies', async () => {
    const { ana } = await company(db);
    const postId = await replied(db, ana, await posted(db, ana));
    const given = { id: crypto.randomUUID(), postId, text: 'Deeper' };
    expect(await createCommunityReply(db, ana, given)).toBe('not_found');
  });

  it('stops for a while after many in a minute, counting what was deleted', async () => {
    const { ana } = await company(db);
    for (let i = 0; i < COMMUNITY_LIMITS.inMinute; i += 1) {
      await deleteCommunityPost(db, ana, await posted(db, ana));
    }
    const given = { id: crypto.randomUUID(), title: 'One more', text: 'One more' };
    expect(await createCommunityPost(db, ana, given)).toBe('limit');
    await db
      .update(communityPosts)
      .set({ createdAt: sql`now() - interval '2 minutes'` })
      .where(eq(communityPosts.authorId, ana.id));
    expect(await createCommunityPost(db, ana, given)).toBe('written');
  });

  it('stops for the day after many posts, while replies still go', async () => {
    const { organisationId, ana } = await company(db);
    const createdAt = new Date(Date.now() - 3_600_000);
    const row = { authorId: ana.id, createdAt };
    for (let i = 0; i < COMMUNITY_LIMITS.postsInDay; i += 1) {
      await seedCommunityPost(db, organisationId, row);
    }
    const given = { id: crypto.randomUUID(), title: 'One more', text: 'One more' };
    expect(await createCommunityPost(db, ana, given)).toBe('limit');
    const [{ id }] = await listCommunityPosts(db, ana, PAGE);
    await replied(db, ana, id);
  });

  it('too much is refused by the database, too', async () => {
    const { organisationId } = await company(db);
    const body = 'a'.repeat(5001);
    const long = seedCommunityPost(db, organisationId, { body });
    expect(await constraintOf(long)).toBe('community_posts_body_length');
    const deleted = seedCommunityPost(db, organisationId, { deletedAt: new Date() });
    expect(await constraintOf(deleted)).toMatch(/^community_posts_(deleted|kind)$/);
  });
});
