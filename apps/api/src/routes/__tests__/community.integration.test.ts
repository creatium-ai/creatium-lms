import {
  CommunityPost,
  CommunityPosts,
  CommunityReports,
  LearnerNotifications,
  MAX_COMMUNITY_TEXT,
  MeResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openWorld, type SignedInActor, type World } from '../../__tests__/world.js';

const MINE = '/me/community';
const ADMIN = '/admin/community';
const POSTS = '/community/posts';
const REPORTS = '/community/reports';
let w: World;
let admin: SignedInActor;
let ana: SignedInActor;
let ben: SignedInActor;
beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['it_admin']);
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  await w.db.delete(schema.communitySettings);
  await w.db.delete(schema.communityPosts);
  [ana, ben] = [await w.actor(), await w.actor()];
});

const turnOn = () => admin.call('put', ADMIN, { enabled: true, version: 0 });
const body = (more: object = {}) => ({
  ...{ id: crypto.randomUUID(), title: 'Flour?', text: 'Where is it?' },
  ...more,
});
async function posted(who = ana, more: object = {}): Promise<string> {
  const answer = await who.call('post', MINE, body(more));
  expect(answer.status).toBe(201);
  return answer.body.id as string;
}
async function replied(postId: string, who = ben, text = 'In the cellar'): Promise<string> {
  const given = { id: crypto.randomUUID(), text };
  const answer = await who.call('post', `${MINE}/${postId}/replies`, given);
  expect(answer.status).toBe(201);
  return given.id;
}
const open = async (id: string, who = ana) =>
  CommunityPost.parse((await who.call('get', `${MINE}/${id}`)).body);

describe('Community', () => {
  it('is not there until an admin turns it on', async () => {
    const menu = async () => MeResponse.parse((await ana.call('get', '/me')).body).hasCommunity;
    expect((await ana.call('get', MINE)).status).toBe(404);
    expect((await ana.call('post', MINE, body())).status).toBe(404);
    expect((await admin.call('get', REPORTS)).status).toBe(404);
    expect(await menu()).toBeUndefined();
    expect((await ana.call('put', ADMIN, { enabled: true, version: 0 })).status).toBe(403);
    expect((await turnOn()).body).toEqual({ enabled: true, version: 1 });
    const empty = { moderates: false, pinned: [], items: [], nextCursor: null };
    expect((await ana.call('get', MINE)).body).toEqual(empty);
    expect(await menu()).toBe(true);
    expect((await admin.call('put', ADMIN, { enabled: false, version: 0 })).status).toBe(409);
  });

  it('has posts with replies, a notice that leads there, and no email address', async () => {
    await turnOn();
    const id = await posted();
    await replied(id);
    const answer = await ben.call('get', MINE);
    expect(CommunityPosts.parse(answer.body).items).toMatchObject([
      { id, title: 'Flour?', replies: 1, mine: false, author: {} },
    ]);
    expect(JSON.stringify(answer.body)).not.toContain('@');
    expect((await open(id)).items).toMatchObject([{ text: 'In the cellar' }]);
    const bell = LearnerNotifications.parse((await ana.call('get', '/me/notifications')).body);
    expect(bell.items).toMatchObject([{ communityPostId: id, title: 'New reply' }]);
  });

  it('comes a page at a time, the replies with the oldest first', async () => {
    await turnOn();
    const id = await posted();
    for (const text of ['One', 'Two', 'Three']) {
      await replied(id, ben, text);
    }
    const one = `${MINE}/${id}?limit=2`;
    const first = CommunityPost.parse((await ana.call('get', one)).body);
    expect(first.items.map(({ text }) => text)).toEqual(['One', 'Two']);
    const rest = await ana.call('get', `${one}&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(rest.body).toMatchObject({ items: [{ text: 'Three' }], nextCursor: null });
  });

  it.each([
    ['no words', { text: ' ' }],
    ['too many', { text: 'a'.repeat(MAX_COMMUNITY_TEXT + 1) }],
    ['a hidden character', { text: 'a\u0000b' }],
    ['two lines in the title', { title: 'a\nb' }],
    ['something more', { html: '<b>' }],
  ])('refuses a post with %s', async (_what, more) => {
    await turnOn();
    expect((await ana.call('post', MINE, body(more))).status).toBe(400);
  });

  it('lets only the writer change or delete it', async () => {
    await turnOn();
    const id = await posted();
    const one = `${MINE}/${id}`;
    const edit = { title: 'Rye?', text: 'Where?', version: 1 };
    for (const who of [ben, admin]) {
      expect((await who.call('put', one, edit)).status).toBe(404);
      expect((await who.call('delete', one)).status).toBe(404);
    }
    expect((await ana.call('put', one, edit)).status).toBe(204);
    expect((await ana.call('put', one, { ...edit, text: 'Old' })).status).toBe(409);
    expect(await open(id)).toMatchObject({ title: 'Rye?', edited: true });
    expect((await ana.call('delete', one)).status).toBe(204);
    expect((await ana.call('get', one)).status).toBe(404);
  });

  it('says to wait after many posts', async () => {
    await turnOn();
    for (let i = 0; i < 5; i += 1) {
      await posted();
    }
    expect((await ana.call('post', MINE, body())).status).toBe(429);
  });
});

describe('who runs Community', () => {
  it('is an admin, and nobody who only may change courses', async () => {
    await turnOn();
    const id = await posted();
    const author = await w.actor(['author']);
    for (const who of [ana, author]) {
      expect((await who.call('get', REPORTS)).status).toBe(403);
      expect((await who.call('delete', `${POSTS}/${id}`)).status).toBe(403);
      const pin = await who.call('put', `${POSTS}/${id}/pinned`, { pinned: true });
      expect(pin.status).toBe(403);
      const close = await who.call('put', `${POSTS}/${id}/closed`, { closed: true });
      expect(close.status).toBe(403);
    }
    expect((await open(id, author)).moderates).toBe(false);
    expect((await open(id, admin)).moderates).toBe(true);
  });

  it('sees what was reported, and leaves it or removes it', async () => {
    await turnOn();
    const id = await posted();
    const [kind, bad] = [await replied(id, ben, 'Kind'), await replied(id, ben, 'Bad words')];
    for (const reply of [kind, bad]) {
      expect((await ana.call('post', `${MINE}/${reply}/report`)).status).toBe(204);
    }
    const waiting = async () =>
      CommunityReports.parse((await admin.call('get', REPORTS)).body).items.map(({ text }) => text);
    expect(await waiting()).toEqual(['Kind', 'Bad words']);
    expect((await admin.call('delete', `${REPORTS}/${kind}`)).status).toBe(204);
    expect((await admin.call('delete', `${REPORTS}/${kind}`)).status).toBe(404);
    expect((await admin.call('delete', `${POSTS}/${bad}`)).status).toBe(204);
    expect(await waiting()).toEqual([]);
    expect((await open(id)).items.map(({ text }) => text)).toEqual(['Kind']);
  });

  it('pins three posts at most, and closes one for new replies', async () => {
    await turnOn();
    const ids = [];
    for (let i = 0; i < 4; i += 1) {
      ids.push(await posted());
    }
    const pin = (id: string) => admin.call('put', `${POSTS}/${id}/pinned`, { pinned: true });
    const answers = [];
    for (const id of ids) {
      answers.push(await pin(id));
    }
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204, 409]);
    expect(answers[3].body.error.details).toMatchObject([{ path: 'pinned' }]);
    const list = CommunityPosts.parse((await ana.call('get', MINE)).body);
    expect([list.pinned.length, list.items.length]).toEqual([3, 1]);

    await admin.call('put', `${POSTS}/${ids[0]}/closed`, { closed: true });
    const late = await ben.call('post', `${MINE}/${ids[0]}/replies`, {
      id: crypto.randomUUID(),
      text: 'Late',
    });
    expect(late.status).toBe(409);
    expect(late.body.error.details).toMatchObject([{ path: 'closed' }]);
  });
});
