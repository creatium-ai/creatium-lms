import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCommunityPost } from '../../__tests__/community-seeds.js';
import { openTestDb, type TestDb } from '../../__tests__/test-db.js';
import { seedActor } from '../../__tests__/people.js';
import { communityReports, roleAssignments } from '../../schema.js';
import {
  closeCommunityPost,
  closeCommunityReports,
  COMMUNITY_LIMITS,
  createCommunityReply,
  deleteCommunityPost,
  editCommunityPost,
  getCommunitySettings,
  listCommunityPosts,
  listCommunityReports,
  PINNED,
  pinCommunityPost,
  pinnedCommunityPosts,
  readCommunityPost,
  removeCommunityPost,
  reportCommunityPost,
  updateCommunitySettings,
} from '../index.js';
import { actionsOf, company, PAGE, posted, replied, RULES, RUNS } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

describe('a report', () => {
  it('shows the admins what was written, once for everybody who reports it', async () => {
    const { admin, ana, ben, person } = await company(db);
    const postId = await posted(db, ana, 'Flour', 'Fine words');
    const id = await replied(db, ben, postId, 'Bad words');
    expect(await reportCommunityPost(db, ana, id)).toBe('reported');
    expect(await reportCommunityPost(db, ana, id)).toBe('reported');
    expect(await reportCommunityPost(db, await person(), id)).toBe('reported');
    expect(await listCommunityReports(db, admin)).toEqual([
      {
        ...{ id, postId, title: 'Flour', text: 'Bad words', isReply: true, people: 2 },
        ...{ author: { name: 'Ben Ode' }, edited: false, at: expect.any(String) },
      },
    ]);
  });

  it('is not for what one wrote, for another company, or for ever more', async () => {
    const { organisationId, ana, ben } = await company(db);
    const { ana: stranger } = await company(db);
    const id = await posted(db, ana);
    expect(await reportCommunityPost(db, ana, id)).toBe('not_found');
    expect(await reportCommunityPost(db, stranger, id)).toBe('not_found');
    for (let i = 0; i < COMMUNITY_LIMITS.reportsInDay; i += 1) {
      const postId = await seedCommunityPost(db, organisationId);
      await reportCommunityPost(db, ben, postId);
    }
    expect(await reportCommunityPost(db, ben, id)).toBe('limit');
  });

  it('says when the text was changed after the first report, and not before', async () => {
    const { admin, ana, ben, person } = await company(db);
    const id = await posted(db, ana, 'Flour', 'Words');
    const change = (text: string, version: number) =>
      editCommunityPost(db, ana, { id, text, version });
    expect(await change('Bad words', 1)).toBe('saved');
    await reportCommunityPost(db, ben, id);
    expect(await listCommunityReports(db, admin)).toMatchObject([{ edited: false }]);
    expect(await change('Fine words', 2)).toBe('saved');
    await reportCommunityPost(db, await person(), id);
    expect(await listCommunityReports(db, admin)).toMatchObject([
      { text: 'Fine words', edited: true },
    ]);
  });

  it('goes with the text when that is deleted', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const id = await posted(db, ana);
    const reply = await replied(db, ben, id);
    await reportCommunityPost(db, ben, id);
    await reportCommunityPost(db, ana, reply);
    await deleteCommunityPost(db, ana, id);
    expect(await listCommunityReports(db, admin)).toEqual([]);
    const ofCompany = eq(communityReports.organisationId, organisationId);
    expect(await db.$count(communityReports, ofCompany)).toBe(0);
  });

  it('about an admin is for the other admins', async () => {
    const { organisationId, admin, ana } = await company(db);
    const other = await seedActor(db, organisationId, 'it_admin');
    const id = await posted(db, admin);
    await reportCommunityPost(db, ana, id);
    expect(await listCommunityReports(db, admin)).toEqual([]);
    expect(await closeCommunityReports(db, admin, RUNS, id)).toBe('not_found');
    expect(await closeCommunityReports(db, other, RUNS, id)).toBe('done');
    expect(await closeCommunityReports(db, other, RUNS, id)).toBe('not_found');
    expect(await readCommunityPost(db, ana, { id, ...PAGE })).toBeDefined();
  });
});

describe('an admin', () => {
  it('removes a post or a reply, and the record names nobody and no words', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const id = await posted(db, ana);
    const reply = await replied(db, ben, id);
    expect(await removeCommunityPost(db, admin, RUNS, reply)).toBe('done');
    expect((await readCommunityPost(db, ana, { id, ...PAGE }))?.items).toEqual([]);
    expect(await removeCommunityPost(db, admin, RUNS, id)).toBe('done');
    expect(await removeCommunityPost(db, admin, RUNS, id)).toBe('not_found');
    expect(await listCommunityPosts(db, ana, PAGE)).toEqual([]);
    const removed = 'community.post_removed';
    expect(await actionsOf(db, organisationId)).toEqual([removed, removed]);
  });

  it('closes a post for new replies, and opens it again', async () => {
    const { organisationId, admin, ana, ben } = await company(db);
    const id = await posted(db, ana);
    const reply = () =>
      createCommunityReply(db, ben, { id: crypto.randomUUID(), postId: id, text: 'Hi' });
    const set = (closed: boolean) => closeCommunityPost(db, admin, RUNS, { id, closed });
    expect([await set(true), await set(true), await reply()]).toEqual(['done', 'done', 'closed']);
    expect(await readCommunityPost(db, ben, { id, ...PAGE })).toMatchObject({ closed: true });
    expect([await set(false), await reply()]).toEqual(['done', 'written']);
    expect(await actionsOf(db, organisationId)).toEqual([
      'community.post_closed',
      'community.post_opened',
    ]);
  });

  it('keeps a few posts at the top, apart from the others', async () => {
    const { admin, organisationId, ana } = await company(db);
    const ids: string[] = [];
    for (let i = 0; i <= PINNED; i += 1) {
      ids.push(await seedCommunityPost(db, organisationId, { title: `Post ${i}` }));
    }
    const pin = (id: string, pinned = true) => pinCommunityPost(db, admin, RUNS, { id, pinned });
    const outcomes = [];
    for (const id of ids) {
      outcomes.push(await pin(id));
    }
    expect(outcomes).toEqual(['done', 'done', 'done', 'full']);
    const titles = (posts: { title: string }[]) => posts.map(({ title }) => title);
    expect(titles(await pinnedCommunityPosts(db, ana))).toEqual(['Post 2', 'Post 1', 'Post 0']);
    expect(titles(await listCommunityPosts(db, ana, PAGE))).toEqual(['Post 3']);
    expect(await listCommunityPosts(db, ana, { ...PAGE, search: 'post' })).toHaveLength(4);
    expect(await pin(ids[0], false)).toBe('done');
    expect(await pin(ids[3])).toBe('done');
  });

  it('can do none of it for a reply that only a post has', async () => {
    const { admin, ana } = await company(db);
    const id = await replied(db, ana, await posted(db, ana));
    expect(await pinCommunityPost(db, admin, RUNS, { id, pinned: true })).toBe('not_found');
    expect(await closeCommunityPost(db, admin, RUNS, { id, closed: true })).toBe('not_found');
  });

  it('does nothing in another company, or once the role is gone', async () => {
    const { ana } = await company(db);
    const { admin } = await company(db);
    const id = await posted(db, ana);
    expect(await removeCommunityPost(db, admin, RUNS, id)).toBe('not_found');
    await db.delete(roleAssignments).where(eq(roleAssignments.userId, admin.id));
    expect(await removeCommunityPost(db, admin, RUNS, id)).toBe('not_allowed');
  });
});

describe('the switch', () => {
  it('is recorded once, and tells who was second', async () => {
    const { organisationId, admin } = await company(db);
    const set = (enabled: boolean, version: number) =>
      updateCommunitySettings(db, admin, RULES, { enabled, version });
    const off = { status: 'updated', settings: { enabled: false, version: 2 } };
    expect([await set(false, 1), await set(false, 1)]).toEqual([off, off]);
    expect(await set(true, 1)).toEqual({ status: 'conflict' });
    expect(await getCommunitySettings(db, organisationId)).toEqual(off.settings);
    expect(await actionsOf(db, organisationId)).toEqual(['community.turned_off']);
  });
});
