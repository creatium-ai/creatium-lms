import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MAX_PAGE_LENGTH, PageVersion, PageVersions, SavedPage } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { pageDoc } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let first: Actor;
let second: Actor;
beforeAll(async () => {
  w = await openWorld();
  first = await w.actor(['author']);
  second = await w.actor(['author']);
  await w.db.update(schema.users).set({ displayName: 'Sam' }).where(eq(schema.users.id, first.id));
});
afterAll(() => w.close());

async function written() {
  const doc = pageDoc('Before');
  const { id } = SavedPage.parse((await first.call('post', '/lesson-pages', { doc })).body);
  const page = `/lesson-pages/${id}`;
  const list = page + '/versions';
  expect((await first.call('put', page, { revision: 1, doc })).status).toBe(200);
  expect((await first.call('get', list)).body).toEqual({ versions: [] });
  const next = { revision: 2, doc: pageDoc('Now') };
  expect((await second.call('put', page, next)).status).toBe(200);
  const { body } = await second.call('get', list);
  const [version] = PageVersions.parse(body).versions;
  expect(body).toEqual({
    versions: [{ id: version.id, authorName: 'Sam', writtenAt: expect.any(String) }],
  });
  const one = list + '/' + version.id;
  return { id, page, list, one, restore: one + '/restore', version };
}

it('restores as a new save even for the same author, and can undo it', async () => {
  const { page, list, one, restore } = await written();
  expect((await second.call('get', one)).body).toEqual({ doc: pageDoc('Before') });
  expect((await second.call('post', restore, {})).status).toBe(400);
  expect(await second.call('post', restore, { revision: 2 })).toMatchObject({
    status: 409,
    body: { error: { code: 'page_changed' } },
  });
  expect((await second.call('post', restore, { revision: 3 })).body.revision).toBe(4);
  expect((await first.call('get', page)).body.doc).toEqual(pageDoc('Before'));
  const { versions } = PageVersions.parse((await first.call('get', list)).body);
  expect(versions.map((row) => row.authorName)).toEqual([null, 'Sam']);
  const undo = list + '/' + versions[0].id + '/restore';
  expect((await second.call('post', undo, { revision: 4 })).body.revision).toBe(5);
  expect((await first.call('get', page)).body.doc).toEqual(pageDoc('Now'));
});

it('lets the same author undo a replacement save with ordinary save permissions', async () => {
  const { page, list } = await written();
  const body = { revision: 3, doc: pageDoc('Published'), keepPrevious: true };
  expect((await (await w.actor()).call('put', page, body)).status).toBe(403);
  expect((await second.call('put', page, body)).status).toBe(200);
  const { versions } = PageVersions.parse((await second.call('get', list)).body);
  expect(versions).toHaveLength(2);
  const undo = list + '/' + versions[0].id + '/restore';
  expect((await second.call('post', undo, { revision: 4 })).status).toBe(200);
  expect((await second.call('get', page)).body.doc).toEqual(pageDoc('Now'));
});

it('requires permission, company and the exact page on each route', async () => {
  const { list, one, restore, version } = await written();
  const check = async (actor: Actor, status: number) => {
    expect((await actor.call('get', list)).status).toBe(status);
    expect((await actor.call('get', one)).status).toBe(status);
    expect((await actor.call('post', restore, { revision: 3 })).status).toBe(status);
  };
  await check(await w.actor(), 403);
  await check(await w.actor(['author'], w.otherOrg), 404);
  const wrong = (await written()).list + '/' + version.id;
  expect((await first.call('get', wrong)).status).toBe(404);
  expect((await first.call('post', wrong + '/restore', { revision: 3 })).status).toBe(404);
});

it('refuses restore on a published page', async () => {
  const { id, restore } = await written();
  const added = await first.call('post', '/courses', { title: 'Safety' });
  const path = '/courses/' + added.body.id;
  const items = [{ title: 'Read', content: { kind: 'page', pageId: id } }];
  await first.call('put', path + '/modules', { revision: 0, modules: [{ title: 'One', items }] });
  expect((await first.call('post', path + '/publish')).status).toBeLessThan(300);
  expect(await first.call('post', restore, { revision: 3 })).toMatchObject({
    status: 409,
    body: { error: { code: 'conflict' } },
  });
});

it('opens a link with credentials but leaves the page and history untouched on restore', async () => {
  const { id, one, restore, version } = await written();
  const href = 'https://reader:password@example.org/guide';
  const marks = [{ type: 'link', attrs: { href } }];
  const content = [{ type: 'text', text: 'Guide', marks }];
  const doc = { type: 'doc' as const, content: [{ type: 'paragraph', content }] };
  const { lessonPages, lessonPageVersions: versions } = schema;
  await w.db.update(versions).set({ doc }).where(eq(versions.id, version.id));
  expect(await first.call('get', one)).toMatchObject({ status: 200, body: { doc } });
  const stored = async () => ({
    page: await w.db.select().from(lessonPages).where(eq(lessonPages.id, id)),
    history: await w.db.select().from(versions).where(eq(versions.pageId, id)).orderBy(versions.id),
  });
  const before = await stored();
  expect(await first.call('post', restore, { revision: 3 })).toMatchObject({
    status: 400,
    body: { error: { code: 'validation_failed' } },
  });
  expect(await stored()).toEqual(before);
});

it('bounds both responses and never restores invalid stored content', async () => {
  const { one, restore, version } = await written();
  const doc = pageDoc('x'.repeat(MAX_PAGE_LENGTH));
  expect(PageVersion.safeParse({ doc }).success).toBe(false);
  expect(PageVersions.safeParse({ versions: Array(51).fill(version) }).success).toBe(false);
  const table = schema.lessonPageVersions;
  await w.db.update(table).set({ doc }).where(eq(table.id, version.id));
  expect((await first.call('get', one)).status).toBe(500);
  expect((await first.call('post', restore, { revision: 3 })).status).toBe(500);
});

it('restores the pictures listed by the earlier document', async () => {
  const png = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
  const picture = (await first.call('post', '/lesson-pictures', png)).body.id;
  const doc = pageDoc('Picture', [picture]);
  const { id } = SavedPage.parse((await first.call('post', '/lesson-pages', { doc })).body);
  const page = '/lesson-pages/' + id;
  await second.call('put', page, { revision: 1, doc: pageDoc('Gone') });
  const { versions } = PageVersions.parse((await first.call('get', page + '/versions')).body);
  const path = page + '/versions/' + versions[0].id + '/restore';
  expect((await second.call('post', path, { revision: 2 })).status).toBe(200);
  const table = schema.lessonPages;
  const [row] = await w.db.select().from(table).where(eq(table.id, id));
  expect(row).toMatchObject({ doc, pictureIds: [picture] });
});
