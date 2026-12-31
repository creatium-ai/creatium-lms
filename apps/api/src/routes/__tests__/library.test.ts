import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AuditEventsPage,
  CourseModules,
  ErrorBody,
  ItemLaunchResponse,
  LibraryItem,
  LibraryList,
  MyOutline,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  seedCourse,
  seedCourseFile,
  seedItem,
  seedLibraryItem,
  seedModule,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const PICTURE = 'https://images.example.test/a.webp';

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});

afterAll(async () => {
  await w.close();
});

const codeOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error.code;
const add = (body: object) => author.call('post', '/library-items', body);
const list = async (query = '') =>
  LibraryList.parse((await author.call('get', `/library-items${query}`)).body);

const LINK = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_confirm' };
const EMBED = { ...LINK, activity: 'video', openIn: 'frame' };
const VIDEO = {
  kind: 'video',
  url: 'https://example.test/talk.mp4',
  durationSeconds: null,
  completionPercent: 90,
};
const COACH = { kind: 'coach', url: 'https://coach.example.test/', targetId: 'coach-7' };

describe('package library readers', () => {
  it('paginates packages and uploaded videos in the same management list', async () => {
    const keyword = `Media-${crypto.randomUUID()}`;
    const courseId = await seedCourse(w.db, w.org, { title: `${keyword} video`, published: false });
    await seedCourseFile(w.db, w.org, courseId);
    const packages = await Promise.all(
      (['scorm', 'cmi5'] as const).map((kind) =>
        seedLibraryItem(w.db, w.org, {
          kind,
          title: `${keyword} ${kind}`,
          contentUrl: null,
          completionRule: 'content_reports',
        }),
      ),
    );
    const query = `?search=${keyword}&limit=2`;
    const first = await list(query);
    expect(first).toMatchObject({ total: 3, nextCursor: expect.any(String) });
    expect(first.items).toHaveLength(2);
    const second = await list(`${query}&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second).toMatchObject({ total: 3, nextCursor: null });
    expect(second.items).toHaveLength(1);
    expect([...first.items, ...second.items].map(({ id }) => id).sort()).toEqual(
      [courseId, ...packages].sort(),
    );
  });

  it.each(['scorm', 'cmi5'] as const)('only offers %s in the management library', async (kind) => {
    const title = `Pack-${crypto.randomUUID()}`;
    const id = await seedLibraryItem(w.db, w.org, {
      kind,
      title,
      contentUrl: null,
      completionRule: 'content_reports',
    });
    const path = `/library-items/${id}`;
    const search = `search=${title}`;
    const detail = await author.call('get', path);
    expect(detail.status).toBe(200);
    const item = LibraryItem.parse(detail.body);
    expect(item).toMatchObject({ id, title, usedInCourses: 0, archivedAt: null });
    expect(detail.body).toEqual(item);
    expect(item.content).toEqual({ kind });
    expect(await list(`?${search}`)).toMatchObject({ items: [item], total: 1 });
    expect(await list(`?${search}&kind=${kind}`)).toMatchObject({ items: [item], total: 1 });
    expect(await list(`?${search}&forCourse=true`)).toMatchObject({ items: [], total: 0 });
    expect(await list(`?${search}&forCourse=true&kind=${kind}`)).toMatchObject({
      items: [],
      total: 0,
    });

    const foreign = await seedLibraryItem(w.db, w.otherOrg, {
      kind,
      title,
      contentUrl: null,
      completionRule: 'content_reports',
    });
    expect((await author.call('get', `/library-items/${foreign}`)).status).toBe(404);
    expect((await author.call('post', `/library-items/${foreign}/archive`)).status).toBe(404);
    expect((await author.call('patch', path, { content: LINK })).status).toBe(404);

    const archived = await author.call('post', `${path}/archive`);
    expect(archived.status).toBe(200);
    expect(LibraryItem.parse(archived.body)).toMatchObject({
      content: { kind },
      archivedAt: expect.any(String),
    });
    expect(await list(`?${search}`)).toMatchObject({ items: [], total: 0 });
    expect(await list(`?${search}&archived=true&kind=${kind}`)).toMatchObject({
      items: [{ id, content: { kind } }],
      total: 1,
    });
    const restored = await author.call('post', `${path}/restore`);
    expect(restored.status).toBe(200);
    expect(LibraryItem.parse(restored.body)).toMatchObject({ content: { kind }, archivedAt: null });
  });
});

describe('who may use the library', () => {
  const ROUTES = [
    ['get', '/library-items'],
    ['post', '/library-items'],
    ['get', `/library-items/${ID}`],
    ['patch', `/library-items/${ID}`],
    ['post', `/library-items/${ID}/archive`],
    ['post', `/library-items/${ID}/restore`],
  ] as const;

  it.each(ROUTES)('%s %s asks to sign in, and is closed to learners', async (method, path) => {
    expect((await request(w.server)[method](path)).status).toBe(401);
    const learner = await w.actor();
    const manager = await w.actor(['manager']);
    expect((await learner.call(method, path)).status).toBe(403);
    expect((await manager.call(method, path)).status).toBe(403);
  });
});

describe('POST /library-items', () => {
  it.each([
    ['a web page', LINK],
    ['a lesson shown in the course page', EMBED],
    ['a video', VIDEO],
    ['a coach', COACH],
    ['a roleplay', { ...COACH, kind: 'roleplay' }],
  ])('adds %s, and the list then has it', async (_, content) => {
    const title = `Item ${crypto.randomUUID()}`;
    const res = await add({ title, content, thumbnailUrl: PICTURE });

    expect(res.status).toBe(201);
    const item = LibraryItem.parse(res.body);
    expect(item).toMatchObject({ title, content, description: null, thumbnailUrl: PICTURE });
    expect(item).toMatchObject({ usedInCourses: 0, archivedAt: null });
    expect((await list(`?search=${title}`)).items).toEqual([item]);
  });

  it('keeps an empty description as none', async () => {
    const res = await add({ title: 'Plain', content: LINK, description: '  ' });
    expect(LibraryItem.parse(res.body).description).toBeNull();
  });

  it.each([
    ['a package', { title: 'P', content: { kind: 'scorm' } }],
    ['a script address', { title: 'S', content: { ...LINK, url: 'javascript:alert(1)' } }],
    ['a label it does not know', { title: 'L', content: { ...LINK, activity: 'game' } }],
    ['a frame without https', { title: 'F', content: { ...EMBED, url: 'http://example.test/' } }],
    ['a label on a video file', { title: 'V', content: { ...VIDEO, activity: 'video' } }],
    ['no title', { content: LINK }],
  ])('refuses %s', async (_, body) => {
    const res = await add(body);
    expect(res.status).toBe(400);
    expect(codeOf(res)).toBe('validation_failed');
  });
});

describe('GET /library-items', () => {
  it('keeps packages out of course picker pages and generic item changes', async () => {
    const label = `Picker packages ${crypto.randomUUID()}`;
    const item = await seedLibraryItem(w.db, w.org, { title: label });
    const packages = await Promise.all(
      (['scorm', 'cmi5'] as const).map((kind) =>
        seedLibraryItem(w.db, w.org, {
          kind,
          title: label,
          contentUrl: null,
          completionRule: 'content_reports',
        }),
      ),
    );

    const res = await author.call(
      'get',
      `/library-items?search=${encodeURIComponent(label)}&limit=1&forCourse=true`,
    );
    expect(res.status).toBe(200);
    const page = LibraryList.parse(res.body);
    expect(page.items.map(({ id }) => id)).toEqual([item]);
    expect({ total: page.total, next: page.nextCursor }).toEqual({ total: 1, next: null });

    for (const id of packages) {
      const path = `/library-items/${id}`;
      expect((await author.call('patch', path, { title: 'Changed' })).status).toBe(404);
      expect(
        await w.db.select().from(schema.libraryItems).where(eq(schema.libraryItems.id, id)),
      ).toMatchObject([{ title: label, archivedAt: null }]);
    }
  });

  it('pages with the cursor it hands out, filters by kind and says the total', async () => {
    const titled = (n: number) => ({ title: `Paged ${n}` });
    for (const n of [1, 2, 3]) {
      await add({ ...titled(n), content: n === 2 ? VIDEO : LINK });
    }
    const first = await list('?search=paged&limit=2');
    const second = await list(`?search=paged&limit=2&cursor=${first.nextCursor}`);

    expect(first.items.map((item) => item.title)).toEqual(['Paged 3', 'Paged 2']);
    expect(second.items.map((item) => item.title)).toEqual(['Paged 1']);
    expect([first.total, second.nextCursor]).toEqual([3, null]);
    expect((await list('?search=paged&kind=video')).total).toBe(1);
  });

  it('leaves out what a course cannot hold yet, when asked for a course', async () => {
    for (const [title, content] of Object.entries({
      page: LINK,
      film: VIDEO,
      coach: COACH,
      embed: EMBED,
    })) {
      await add({ title: `Fits ${title}`, content });
    }
    const titles = async (query: string) =>
      (await list(`?search=fits&${query}`)).items.map((item: { title: string }) => item.title);
    expect(await titles('forCourse=true')).toEqual(['Fits embed', 'Fits film', 'Fits page']);
    expect(await titles('forCourse=true&kind=video')).toEqual(['Fits embed', 'Fits film']);
    expect(await titles('forCourse=true&kind=coach')).toEqual([]);
    expect(await titles('forCourse=false')).toHaveLength(4);
  });

  it.each(['?cursor=AAAA', '?kind=unknown', '?archived=maybe', '?forCourse=1'])(
    'refuses %s',
    async (query) => {
      const res = await author.call('get', `/library-items${query}`);
      expect(res.status).toBe(400);
    },
  );

  it('has the uploaded videos too, each with the course it is', async () => {
    const id = await seedCourse(w.db, w.org, {
      title: 'Filmed here',
      published: false,
      coverPhoto: 'team-table',
    });
    const file = await seedCourseFile(w.db, w.org, id);
    await seedCourseFile(w.db, w.otherOrg, await seedCourse(w.db, w.otherOrg, { title: 'Filmed' }));
    await add({ title: 'Filmed elsewhere', content: VIDEO });

    const { items, total } = await list('?search=filmed&kind=video');
    expect(items.map((item) => [item.title, item.courseId])).toEqual([
      ['Filmed elsewhere', undefined],
      ['Filmed here', id],
    ]);
    expect(total).toBe(2);
    expect(items[1]).toMatchObject({
      id,
      coverPhoto: 'team-table',
      coverVersion: null,
      usedInCourses: 0,
      archivedAt: null,
      content: { kind: 'video', url: null, file: { videoId: file.id } },
    });
    expect((await list('?search=filmed')).total).toBe(2);
    for (const having of ['forCourse=true', 'forCourse=true&kind=video']) {
      const page = await list(`?search=filmed&${having}`);
      expect([page.total, page.items[1]?.courseId]).toEqual([2, id]);
    }
    for (const without of ['kind=link', 'forCourse=true&kind=link', 'archived=true']) {
      const page = await list(`?search=filmed&${without}`);
      expect(page.items.map((item) => item.courseId ?? null)).not.toContain(id);
    }
  });

  it('says in how many courses an item is', async () => {
    const libraryItemId = await seedLibraryItem(w.db, w.org, { title: 'Taken up' });
    const none = { published: false, kind: null, contentUrl: null, completionRule: null };
    const courseId = await seedCourse(w.db, w.org, none);
    const module = await seedModule(w.db, { organisationId: w.org, courseId });
    await seedItem(w.db, module, 0, { libraryItemId });
    expect((await list('?search=taken')).items[0].usedInCourses).toBe(1);
  });
});

describe('changing, archiving and restoring', () => {
  it('answers the item after each, and the audit log says who did what', async () => {
    const { id } = LibraryItem.parse((await add({ title: 'Draft', content: LINK })).body);
    const path = `/library-items/${id}`;

    const changed = await author.call('patch', path, { title: 'Final', content: VIDEO });
    const archived = await author.call('post', `${path}/archive`);
    expect(LibraryItem.parse(changed.body)).toMatchObject({ title: 'Final', content: VIDEO });
    expect(LibraryItem.parse(archived.body).archivedAt).not.toBeNull();
    expect((await list('?search=final')).items).toEqual([]);
    expect((await list('?search=final&archived=true')).total).toBe(1);

    const restored = await author.call('post', `${path}/restore`);
    expect(LibraryItem.parse(restored.body).archivedAt).toBeNull();

    const admin = await w.actor(['admin']);
    const log = await admin.call('get', `/audit-events?subjectType=library_item&subjectId=${id}`);
    const events = AuditEventsPage.parse(log.body).items;
    expect(events.map((event) => [event.action, event.details])).toEqual([
      ['library_item.restored', {}],
      ['library_item.archived', {}],
      ['library_item.updated', { changed: ['title', 'content'] }],
      ['library_item.created', {}],
    ]);
    expect(events[0].subject).toMatchObject({ name: 'Final', status: 'active' });
    expect(events[0].actor?.id).toBe(author.id);
  });

  it('keeps a lesson available to its learner after the library item is archived', async () => {
    const admin = await w.actor(['admin']);
    const learner = await w.actor();
    const added = await add({ title: 'Archived during study', content: LINK });
    expect(added.status).toBe(201);
    const { id: libraryItemId } = LibraryItem.parse(added.body);
    const draft = { published: false, kind: null, contentUrl: null, completionRule: null };
    const courseId = await seedCourse(w.db, w.org, draft);
    const modules = { revision: 0, modules: [{ title: 'Practice', items: [{ libraryItemId }] }] };
    const saved = await author.call('put', `/courses/${courseId}/modules`, modules);
    expect(saved.status).toBe(200);
    const { id: itemId } = CourseModules.parse(saved.body).modules[0].items[0];
    expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
    expect((await admin.call('put', `/courses/${courseId}/enrolments/${learner.id}`)).status).toBe(
      200,
    );

    const launch = () => learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
    const before = await launch();
    expect(before.status).toBe(200);
    const { attemptId } = ItemLaunchResponse.parse(before.body).attempt;
    const archived = await author.call('post', `/library-items/${libraryItemId}/archive`);
    expect(archived.status).toBe(200);
    expect((await list('?search=archived%20during%20study')).items).toEqual([]);

    const after = await launch();
    expect(after.status).toBe(200);
    expect(ItemLaunchResponse.parse(after.body)).toMatchObject({
      attempt: { attemptId },
      content: LINK,
    });
    expect((await learner.call('post', `/me/attempts/${attemptId}/complete`)).status).toBe(200);
    const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
    expect(MyOutline.parse(outline.body)).toMatchObject({
      state: 'completed',
      itemCounts: { total: 1, completed: 1 },
    });

    const [lesson] = await w.db
      .select()
      .from(schema.courseItems)
      .where(eq(schema.courseItems.id, itemId));
    expect(lesson).toMatchObject({ libraryItemId, contentUrl: LINK.url });
    const another = await seedCourse(w.db, w.org, draft);
    const refused = await author.call('put', `/courses/${another}/modules`, modules);
    expect([refused.status, codeOf(refused)]).toEqual([409, 'library_item_unavailable']);
  });

  it('answers one item as it is now, and none of another organisation', async () => {
    const added = LibraryItem.parse((await add({ title: 'Alone', content: LINK })).body);
    const read = await author.call('get', `/library-items/${added.id}`);
    expect(LibraryItem.parse(read.body)).toEqual(added);
    const theirs = await seedLibraryItem(w.db, w.otherOrg);
    const refused = await author.call('get', `/library-items/${theirs}`);
    expect([refused.status, codeOf(refused)]).toEqual([404, 'not_found']);
  });

  it('refuses a change from a copy someone else has changed since', async () => {
    const added = LibraryItem.parse((await add({ title: 'Talk', content: VIDEO })).body);
    const path = `/library-items/${added.id}`;
    const seenUpdatedAt = added.updatedAt;
    const newer = { ...VIDEO, url: 'https://example.test/new.mp4' };
    expect((await author.call('patch', path, { content: newer, seenUpdatedAt })).status).toBe(200);

    const stale = { content: { ...VIDEO, durationSeconds: 60 }, seenUpdatedAt };
    const res = await author.call('patch', path, stale);

    expect([res.status, codeOf(res)]).toEqual([409, 'conflict']);
    expect((await list('?search=talk')).items[0]?.content).toMatchObject({ url: newer.url });
  });

  it('does not find an item of another organisation', async () => {
    const theirs = await seedLibraryItem(w.db, w.otherOrg);
    for (const [method, path, body] of [
      ['patch', '', { title: 'Mine' }],
      ['post', '/archive', undefined],
      ['post', '/restore', undefined],
    ] as const) {
      const res = await author.call(method, `/library-items/${theirs}${path}`, body);
      expect([res.status, codeOf(res)]).toEqual([404, 'not_found']);
    }
  });

  it('refuses a change with nothing in it', async () => {
    expect((await author.call('patch', `/library-items/${ID}`, {})).status).toBe(400);
  });
});
