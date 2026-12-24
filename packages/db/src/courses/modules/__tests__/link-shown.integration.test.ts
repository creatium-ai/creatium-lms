import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../../__tests__/library-seeds.js';
import { VIDEO_ITEM } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { addLibraryItem, listLibraryItems, updateLibraryItem } from '../../../library/index.js';
import { findLibraryItem } from '../../../library/read.js';
import * as schema from '../../../schema.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../index.js';

const { courseItems } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const LINK = { kind: 'link', ...LINK_CONTENT, completionRule: 'on_confirm' } as const;
const SHOWN = { activity: 'video', openIn: 'frame' } as const;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const actor = () => ({ id: null, organisationId: org, requestId: null });
const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, actor(), { courseId, revision, modules: [{ title: 'One', items }] });
const itemOf = async (courseId: string) => {
  const found = await findCourseModules(t.db, org, courseId);
  return found?.modules[0]?.items[0];
};
const lesson = (content: object = SHOWN) => ({
  title: 'Lesson',
  description: null,
  content: { ...LINK, ...content },
});

describe('what a link is, and where it opens', () => {
  it('is saved with an item, kept without content, and changed', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [lesson()]);
    const item = await itemOf(courseId);
    expect(item).toMatchObject(SHOWN);

    const id = item?.id as string;
    await save(courseId, [{ id, title: 'Renamed', description: null }], 1);
    expect(await itemOf(courseId)).toMatchObject({ title: 'Renamed', ...SHOWN });

    const now = { activity: 'assessment', openIn: 'tab' };
    expect(await save(courseId, [{ id, ...lesson(now) }], 2)).toMatchObject({
      counts: { itemsChanged: 1 },
    });
    expect(await itemOf(courseId)).toMatchObject(now);
  });

  it('is a web page in a new tab when nothing is said', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [lesson({})]);
    expect(await itemOf(courseId)).toMatchObject({ activity: null, openIn: 'tab' });
  });

  it('goes with a copy from the library', async () => {
    const { id: libraryItemId } = await addLibraryItem(t.db, actor(), {
      ...lesson(),
      thumbnailUrl: null,
    });
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [{ libraryItemId }]);
    expect(await itemOf(courseId)).toMatchObject(SHOWN);

    const changed = await updateLibraryItem(t.db, actor(), libraryItemId, { content: LINK });
    expect(changed).toMatchObject({ activity: null, openIn: 'tab' });
    expect(await itemOf(courseId)).toMatchObject(SHOWN);
  });

  it('lets a lesson record where its author said so, and a copy too', async () => {
    const roleplay = { activity: 'roleplay', openIn: 'frame', mayRecord: true };
    const item = { ...lesson(roleplay), thumbnailUrl: null };
    const { id: libraryItemId } = await addLibraryItem(t.db, actor(), item);
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [{ libraryItemId }]);
    expect(await itemOf(courseId)).toMatchObject(roleplay);
  });

  it.each([
    ['its label', { activity: 'assessment' }],
    ['where it opens', { openIn: 'tab' }],
    ['when it is done', { completionRule: 'on_open' }],
    ['its address', { contentUrl: 'https://elsewhere.example.org/' }],
  ])('is no longer the one from the library with a change of %s', async (_name, change) => {
    const item = { ...lesson(), thumbnailUrl: null };
    const { id: libraryItemId } = await addLibraryItem(t.db, actor(), item);
    const used = async () => (await findLibraryItem(t.db, org, libraryItemId))?.usedInCourses;
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [{ libraryItemId }]);
    const id = (await itemOf(courseId))?.id as string;
    await save(courseId, [{ id, ...lesson() }], 1);
    expect(await used()).toBe(1);
    await save(courseId, [{ id, ...lesson({ ...SHOWN, ...change }) }], 2);
    expect(await used()).toBe(0);
  });

  it.each([
    ['a video that may record', { ...SHOWN, mayRecord: true }],
    ['a page without a label that may', { openIn: 'frame', mayRecord: true }],
    ['a new tab that may', { activity: 'coach', mayRecord: true }],
    ['a label for a video file', { ...VIDEO_ITEM, activity: 'video' }],
    ['a frame for a video file', { ...VIDEO_ITEM, openIn: 'frame' }],
    ['a label it does not know', { activity: 'game' }],
    ['a place it does not know', { openIn: 'window' }],
  ])('is refused by the table as %s', async (_name, values) => {
    const wrong = values as Parameters<typeof seedLibraryItem>[2];
    await expect(seedLibraryItem(t.db, org, wrong)).rejects.toThrow();

    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [lesson({})]);
    const change = t.db
      .update(courseItems)
      .set(values as Partial<typeof courseItems.$inferInsert>)
      .where(eq(courseItems.courseId, courseId));
    await expect(change).rejects.toThrow();
  });
});

describe('the library by type', () => {
  it('finds a link as what it is shown as', async () => {
    const mine = await seedOrganisation(t.db);
    const add = (title: string, values: Partial<typeof schema.libraryItems.$inferInsert>) =>
      seedLibraryItem(t.db, mine, { id: randomUUID(), ...values, title });
    await add('Page', {});
    await add('Linked video', { activity: 'video' });
    await add('Linked coach', { activity: 'coach' });
    await add('Quiz', { activity: 'assessment' });
    await add('Video file', { ...VIDEO_ITEM });
    const titles = async (shownAs: 'link' | 'video' | 'coach', kinds?: ['link', 'video']) => {
      const filter = { organisationId: mine, archived: false, limit: 25, shownAs, kinds };
      const { items } = await listLibraryItems(t.db, filter);
      return items.map(({ title }) => title).sort();
    };
    expect(await titles('video')).toEqual(['Linked video', 'Video file']);
    expect(await titles('link')).toEqual(['Page', 'Quiz']);
    expect(await titles('coach', ['link', 'video'])).toEqual(['Linked coach']);
  });
});
