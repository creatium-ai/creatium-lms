import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule, VIDEO_ITEM } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { fileItem, READY, seedCourseFile, seedVideo } from '../../../__tests__/video-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import { seedLibraryItem } from '../../../__tests__/library-seeds.js';
import { listLibraryWithUploads } from '../../../library/index.js';
import * as schema from '../../../schema.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../index.js';

const { auditEvents, courseItems, courses, videos } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const KEPT = { kind: 'video', completionPercent: 50 } as const;
const ADDRESS = {
  kind: 'video',
  contentUrl: 'https://example.test/other.mp4',
  completionRule: 'watched_share',
  completionPercent: 80,
  durationSeconds: 60,
} as const;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, unnamed(org), { courseId, revision, modules: [{ title: 'One', items }] });
const itemsOf = (courseId: string) =>
  t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
const letGo = async (courseId: string) =>
  (await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, courseId)))
    .filter(({ action }) => action === 'course.video_detached')
    .map(({ details }) => details);

async function withFile() {
  const video = await seedVideo(t.db, org, null, READY);
  const courseId = await seedCourse(t.db, org, EMPTY);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const id = await seedItem(t.db, module, 0, fileItem(video.id));
  return { courseId, module, id, video, sent: { id, title: 'Renamed', description: null } };
}

describe('saving an item that plays an uploaded file', () => {
  it('keeps the file and its length, with another share to watch or without content', async () => {
    const { courseId, id, video, sent } = await withFile();
    expect(await save(courseId, [{ ...sent, content: KEPT }])).toMatchObject({ status: 'saved' });
    const kept = { id, title: 'Renamed', videoId: video.id, durationSeconds: 600 };
    expect(await itemsOf(courseId)).toMatchObject([{ ...kept, completionPercent: 50 }]);
    await save(courseId, [{ ...sent, title: 'Again' }], 1);
    expect(await itemsOf(courseId)).toMatchObject([
      { ...kept, title: 'Again', completionPercent: 50 },
    ]);
    expect(await letGo(courseId)).toEqual([]);
  });

  it('writes nothing when nothing changed', async () => {
    const { courseId, module, id } = await withFile();
    const same = { id, title: 'Watch the upload', description: null };
    const result = await saveCourseModules(t.db, unnamed(org), {
      courseId,
      revision: 0,
      modules: [{ id: module.id, title: 'Module 1', items: [same] }],
    });
    expect(result).toMatchObject({ status: 'saved', counts: null });
  });

  // An API from before uploaded videos could be lessons does not see one when it saves: it leaves it
  // where it was, and puts whatever comes there on the same place.
  it('puts two items that an older API left at one place one after the other', async () => {
    const { courseId, module, id } = await withFile();
    await seedItem(t.db, module, 0, { ...VIDEO_ITEM, title: 'Also first' });
    await seedItem(t.db, module, 1, { ...VIDEO_ITEM, title: 'After them' });
    const places = async () =>
      (await itemsOf(courseId)).map(({ position }) => position).sort((one, other) => one - other);
    expect(await places()).toEqual([0, 0, 1]);

    const shown = (await findCourseModules(t.db, org, courseId))?.modules[0].items ?? [];
    expect(shown.map((item) => item.id)).toContain(id);
    const same = shown.map(({ id, title, description }) => ({ id, title, description }));
    const again = (revision: number) =>
      saveCourseModules(t.db, unnamed(org), {
        ...{ courseId, revision },
        modules: [{ id: module.id, title: 'Module 1', items: same }],
      });
    expect(await again(0)).toMatchObject({ status: 'saved', counts: { itemsRemoved: 0 } });
    expect(await places()).toEqual([0, 1, 2]);
    expect(await again(1)).toMatchObject({ status: 'saved', counts: null });
  });

  it('lets the file go for an address, or with the item, and says so in the record', async () => {
    const { courseId, id, video, sent } = await withFile();
    await save(courseId, [{ ...sent, content: ADDRESS }]);
    expect(await itemsOf(courseId)).toMatchObject([{ ...ADDRESS, videoId: null }]);
    expect(await letGo(courseId)).toEqual([{ videoId: video.id, itemId: id }]);

    const other = await withFile();
    await save(other.courseId, []);
    expect(await letGo(other.courseId)).toEqual([{ videoId: other.video.id, itemId: other.id }]);
  });

  it('refuses to keep a file the item does not have, says which item, and saves nothing', async () => {
    const { courseId, module, sent } = await withFile();
    const id = await seedItem(t.db, module, 1, VIDEO_ITEM);
    const fileless = { id, title: 'No file', description: null, content: KEPT };
    expect(await save(courseId, [sent, fileless])).toEqual({
      status: 'no_file',
      at: { module: 0, item: 1 },
    });
    expect((await findCourseModules(t.db, org, courseId))?.revision).toBe(0);
  });
});

describe('an uploaded video of the library in another course', () => {
  async function film(values: Partial<typeof courses.$inferInsert> = {}, organisationId = org) {
    const id = await seedCourse(t.db, organisationId, { ...EMPTY, title: 'Lifting' });
    const video = await seedCourseFile(t.db, organisationId, id);
    await t.db
      .update(courses)
      .set({ completionPercent: 70, description: 'First line\nand more', ...values })
      .where(eq(courses.id, id));
    return { id, video };
  }
  const usedIn = async (id: string) => {
    const { items } = await listLibraryWithUploads(t.db, {
      ...{ organisationId: org, archived: false, limit: 100 },
    });
    return items.flatMap((one) =>
      'video' in one && one.course.id === id ? one.usedInCourses : [],
    );
  };

  it('is a new item that plays the same file, and is no copy of a library item', async () => {
    const { id, video } = await film();
    const courseId = await seedCourse(t.db, org, EMPTY);
    expect(await usedIn(id)).toEqual([0]);
    const mine = { libraryItemId: id, title: 'Mine', description: null };
    expect((await save(courseId, [{ libraryItemId: id }, mine])).status).toBe('saved');
    const played = {
      videoId: video.id,
      libraryItemId: null,
      completionPercent: 70,
      durationSeconds: 600,
    };
    const items = (await itemsOf(courseId)).sort((one, other) => one.position - other.position);
    expect(items).toMatchObject([
      { ...played, title: 'Lifting', description: 'First line and more' },
      { ...played, title: 'Mine', description: null },
    ]);
    expect(await usedIn(id)).toEqual([1]);
  });

  it('cuts a long description to what an item can have', async () => {
    const { id } = await film({ description: 'x'.repeat(900) });
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [{ libraryItemId: id }]);
    expect((await itemsOf(courseId))[0].description).toHaveLength(500);
  });

  it.each([
    ['of another company', async () => (await film({}, await seedOrganisation(t.db))).id],
    ['whose course plays something else', () => seedCourse(t.db, org, LINK_CONTENT)],
    [
      'whose file is on its way out',
      async () => {
        const { id, video } = await film();
        await t.db.update(videos).set({ state: 'deleting' }).where(eq(videos.id, video.id));
        return id;
      },
    ],
  ])('is not offered one %s', async (_what, given) => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const libraryItemId = await given();
    expect(await save(courseId, [{ libraryItemId }])).toEqual({
      status: 'not_offered',
      at: { module: 0, item: 0 },
    });
  });
});

it('leaves no copy of a library page behind when the save is refused', async () => {
  const { courseId, module } = await withFile();
  const { pageId } = await seedPage(t.db, org);
  const libraryItemId = await seedLibraryItem(t.db, org, { ...PAGE_ITEM, pageId });
  const address = await seedItem(t.db, module, 1, VIDEO_ITEM);
  const pages = () => t.db.$count(schema.lessonPages);
  const before = await pages();
  const sent = { id: address, title: 'Film', description: null };
  const refused = await save(courseId, [{ libraryItemId }, { ...sent, content: KEPT }]);
  expect(refused).toEqual({ status: 'no_file', at: { module: 0, item: 1 } });
  const gone = { id: crypto.randomUUID(), title: 'Gone', description: null };
  expect(await save(courseId, [{ libraryItemId }, gone])).toEqual({ status: 'unknown' });
  expect(await pages()).toBe(before);
  expect(await save(courseId, [{ libraryItemId }])).toMatchObject({ status: 'saved' });
  expect(await pages()).toBe(before + 1);
});
