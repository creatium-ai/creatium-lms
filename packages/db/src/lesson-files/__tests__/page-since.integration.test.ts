import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { NO_CONTENT } from '../../courses/content-values.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { savePage } from '../../lesson-pages/change.js';
import { updateLibraryItem } from '../../library/index.js';
import * as schema from '../../schema.js';

const { courseItems, lessonPages, libraryItems } = schema;
const SINCE = pageDoc('What a colleague wrote since');

let t: OpenTestDb;
let org: string;
let pageId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  ({ pageId } = await seedPage(t.db, org));
});

const fileContent = (fileId: string) =>
  ({ kind: 'file', contentUrl: null, completionRule: 'on_confirm', fileId }) as const;

async function writeOn(revision = 1): Promise<void> {
  const page = { doc: SINCE, pictureIds: [] };
  expect((await savePage(t.db, org, { id: pageId, revision }, page)).status).toBe('saved');
}

/** The clock of the database here counts in milliseconds, so two steps can have one time. */
const uploadedAfter = () =>
  seedLessonFile(t.db, org, { createdAt: sql`now() + interval '1 second'` as unknown as Date });

/** A file whose upload began at the very time the page was last saved. */
async function uploadedAsSaved(): Promise<string> {
  const [{ updatedAt }] = await t.db
    .update(lessonPages)
    .set({ updatedAt: sql`date_trunc('second', now())` })
    .where(eq(lessonPages.id, pageId))
    .returning();
  return seedLessonFile(t.db, org, { createdAt: updatedAt });
}

const textOf = async () =>
  (await t.db.select().from(lessonPages).where(eq(lessonPages.id, pageId)))[0].doc;

describe('a file for a lesson that is a page', () => {
  let courseId: string;
  let moduleId: string;
  let ids: string[];

  beforeEach(async () => {
    courseId = await seedCourse(t.db, org, { ...NO_CONTENT, hasModules: true, published: false });
    const module = await seedModule(t.db, { organisationId: org, courseId });
    moduleId = module.id;
    ids = [
      await seedItem(t.db, module, 0),
      await seedItem(t.db, module, 1, { ...PAGE_ITEM, pageId }),
    ];
  });

  const putInPlace = async (content: ReturnType<typeof fileContent> | typeof LINK_CONTENT) => {
    const [row] = await t.db.select().from(schema.courses).where(eq(schema.courses.id, courseId));
    const kept = { title: 'Rules', description: null };
    return saveCourseModules(t.db, unnamed(org), {
      courseId,
      revision: row.modulesRevision,
      modules: [
        {
          id: moduleId,
          title: 'One',
          items: [
            { id: ids[0], ...kept },
            { id: ids[1], ...kept, content },
          ],
        },
      ],
    });
  };
  const itemNow = async () =>
    (await t.db.select().from(courseItems).where(eq(courseItems.id, ids[1])))[0];

  it('is refused once the page was written on after the upload, and all of it stays', async () => {
    const fileId = await seedLessonFile(t.db, org);
    await writeOn();
    expect(await putInPlace(fileContent(fileId))).toEqual({
      status: 'item_changed',
      at: { module: 0, item: 1 },
    });
    expect(await itemNow()).toMatchObject({ kind: 'page', pageId, fileId: null });
    expect(await textOf()).toEqual(SINCE);
  });

  it('is refused when the page and the upload have the same time', async () => {
    await writeOn();
    expect(await putInPlace(fileContent(await uploadedAsSaved()))).toMatchObject({
      status: 'item_changed',
    });
  });

  it('takes the place of a page that was last written on before the upload', async () => {
    await writeOn();
    const fileId = await uploadedAfter();
    expect(await putInPlace(fileContent(fileId))).toMatchObject({ status: 'saved' });
    expect(await itemNow()).toMatchObject({ kind: 'file', pageId: null, fileId });
  });

  it('takes the place of a page that nobody wrote on, however new', async () => {
    const fileId = await seedLessonFile(t.db, org, {
      createdAt: sql`now() - interval '1 hour'` as unknown as Date,
    });
    expect(await putInPlace(fileContent(fileId))).toMatchObject({ status: 'saved' });
  });

  it('is refused for the place of a package too, when the page around it was written on', async () => {
    const around = { kind: 'scorm', completionRule: 'content_reports' } as const;
    await t.db.update(courseItems).set(around).where(eq(courseItems.id, ids[1]));
    const early = await seedLessonFile(t.db, org);
    await writeOn();
    expect(await putInPlace(fileContent(early))).toMatchObject({ status: 'item_changed' });
    expect(await itemNow()).toMatchObject({ kind: 'scorm', pageId, fileId: null });
    const late = await uploadedAfter();
    expect(await putInPlace(fileContent(late))).toMatchObject({ status: 'saved' });
    expect(await itemNow()).toMatchObject({ kind: 'file', pageId: null, fileId: late });
  });

  it('leaves no copy of a page behind when the save is refused for a file that is gone', async () => {
    const pages = () => t.db.$count(lessonPages);
    const before = await pages();
    const [row] = await t.db.select().from(schema.courses).where(eq(schema.courses.id, courseId));
    const added = { title: 'New', description: null };
    const page = { kind: 'page', contentUrl: null, completionRule: 'on_confirm', pageId } as const;
    const items = [
      { ...added, content: page },
      { ...added, content: page },
      { ...added, content: fileContent(crypto.randomUUID()) },
    ];
    const modules = [{ title: 'One', items }];
    const { modulesRevision: revision } = row;
    const change = { courseId, revision, modules };
    expect((await saveCourseModules(t.db, unnamed(org), change)).status).toBe('no_such_file');
    expect(await pages()).toBe(before);
  });

  it('is of no matter to a page that stays, or that becomes something else', async () => {
    await writeOn();
    expect(await putInPlace(LINK_CONTENT)).toMatchObject({ status: 'saved' });
  });
});

it('does not take the place of a page in the library that was written on since', async () => {
  const id = await seedLibraryItem(t.db, org, { ...PAGE_ITEM, pageId });
  const early = await seedLessonFile(t.db, org);
  await writeOn();
  const change = (fileId: string) =>
    updateLibraryItem(t.db, unnamed(org), id, { content: fileContent(fileId) });
  expect(await change(early)).toBe('changed_elsewhere');
  const itemNow = async () =>
    (await t.db.select().from(libraryItems).where(eq(libraryItems.id, id)))[0];
  expect(await itemNow()).toMatchObject({ kind: 'page', pageId });
  expect(await change(await uploadedAsSaved())).toBe('changed_elsewhere');
  const late = await uploadedAfter();
  await change(late);
  expect(await itemNow()).toMatchObject({ kind: 'file', pageId: null, fileId: late });
});
