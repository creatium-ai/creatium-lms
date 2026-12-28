import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { LINK_CONTENT, seedCourse, seedEnrolment } from '../../../__tests__/course-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { newPackage } from '../../../__tests__/scorm-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { findMyItemPage, findPage, sweepPages } from '../../../lesson-pages/index.js';
import * as schema from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { addScormPackage } from '../../scorm/index.js';
import {
  findCourseModules,
  type ItemContentValues,
  saveCourseModules,
  type SentItem,
} from '../index.js';
import { itemTitle, type PackageTarget } from '../packages.js';

const { attempts, auditEvents, courseItems, courses, scormPackages } = schema;
const { MAX_COURSE_ITEMS, MAX_MODULE_ITEMS } = schema;

const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };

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
const upload = (courseId: string, target?: PackageTarget, title = 'Pricing game') =>
  addScormPackage(t.db, actor(), newPackage(courseId, { target, title }));
const read = async (courseId: string) => (await findCourseModules(t.db, org, courseId))!;
const packagesOf = (courseId: string) =>
  t.db
    .select({ itemId: scormPackages.itemId, version: scormPackages.version })
    .from(scormPackages)
    .where(eq(scormPackages.courseId, courseId))
    .orderBy(scormPackages.createdAt);

async function aModule() {
  const courseId = await seedCourse(t.db, org, EMPTY);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const link = await seedItem(t.db, module, 0, { title: 'Page' });
  return { courseId, module, moduleId: module.id, link };
}

describe('a package for a module', () => {
  it('is a new item at its end, called what the package is called', async () => {
    const { courseId, moduleId, link } = await aModule();
    const result = await upload(courseId, { moduleId });

    const itemId = result.status === 'added' ? result.package.itemId : null;
    const { revision, modules } = await read(courseId);
    expect(revision).toBe(1);
    expect(modules[0].items).toMatchObject([
      { id: link },
      { id: itemId, title: 'Pricing game', kind: 'scorm', contentUrl: null, started: false },
    ]);
    expect(await packagesOf(courseId)).toEqual([{ itemId, version: 1 }]);
  });

  it('is on record with its item', async () => {
    const { courseId, moduleId } = await aModule();
    const { itemId } = await seedCmi5Package(t.db, org, courseId, { target: { moduleId } });
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, courseId));
    expect(events).toMatchObject([
      { action: 'course.cmi5_package_added', details: { version: '1', itemId } },
    ]);
  });

  it('counts versions for each item', async () => {
    const { courseId, moduleId } = await aModule();
    const first = await upload(courseId, { moduleId });
    await upload(courseId, { moduleId });
    const itemId = first.status === 'added' ? (first.package.itemId as string) : '';
    await upload(courseId, { itemId });
    expect((await packagesOf(courseId)).map(({ version }) => version)).toEqual([1, 1, 2]);
  });

  it('is refused when the module is full', async () => {
    const { courseId, module, moduleId } = await aModule();
    const row = { ...SCORM_ITEM, organisationId: org, courseId, moduleId: module.id };
    const more = Array.from({ length: MAX_MODULE_ITEMS - 1 }, (_, at) => ({
      ...row,
      position: at + 1,
    }));
    await t.db.insert(courseItems).values(more);
    expect(await upload(courseId, { moduleId })).toEqual({ status: 'module_full' });
    expect(await packagesOf(courseId)).toEqual([]);
  });

  it('is refused when the course is full, not counting items that were removed', async () => {
    const { courseId, module } = await aModule();
    const course = { organisationId: org, courseId };
    const others = [await seedModule(t.db, course, 1), await seedModule(t.db, course, 2)];
    const row = { ...SCORM_ITEM, ...course };
    const fill = (moduleId: string, from: number, count: number) =>
      t.db
        .insert(courseItems)
        .values(
          Array.from({ length: count }, (_, at) => ({ ...row, moduleId, position: from + at })),
        );
    await fill(module.id, 1, MAX_MODULE_ITEMS - 1);
    await fill(others[0].id, 0, MAX_COURSE_ITEMS - MAX_MODULE_ITEMS - 1);
    await t.db.insert(courseItems).values({ ...row, position: 0, removedAt: new Date() });

    const target = { moduleId: others[1].id };
    expect(await upload(courseId, target)).toMatchObject({ status: 'added' });
    expect(await upload(courseId, target)).toEqual({ status: 'course_full' });
  });
});

describe('a package in a page', () => {
  /** A lesson someone wrote, with a package uploaded to it. */
  async function packed() {
    const { courseId, module } = await aModule();
    const { pageId } = await seedPage(t.db, org);
    const itemId = await seedItem(t.db, module, 1, { ...PAGE_ITEM, pageId });
    expect(await upload(courseId, { itemId })).toMatchObject({ status: 'added' });
    const now = async () => (await read(courseId)).modules[0].items.find(({ id }) => id === itemId);
    /** Saves the item again with this in it. */
    const send = async (content: ItemContentValues) => {
      const { revision, modules } = await read(courseId);
      const items = modules[0].items.map(({ id, title, description }) => ({
        ...{ id, title, description },
        ...(id === itemId ? { content } : {}),
      }));
      return saveCourseModules(t.db, actor(), {
        courseId,
        revision,
        modules: [{ id: module.id, title: 'M', items }],
      });
    };
    return { courseId, itemId, pageId, now, send };
  }
  const packaged = (pageId: string): ItemContentValues => ({
    kind: 'scorm',
    contentUrl: null,
    completionRule: 'content_reports',
    pageId,
  });

  it('shows the page to an enrolled learner only while the course is available', async () => {
    const { courseId, itemId, pageId } = await packed();
    const userId = await seedPerson(t.db, org, { status: 'active' });
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    await t.db.insert(schema.enrolments).values({ organisationId: org, userId, courseId });
    const request = { organisationId: org, userId, courseId, itemId };
    expect(await findMyItemPage(t.db, request)).toMatchObject({ id: pageId });
    expect(await deleteCourse(t.db, actor(), courseId)).toBe('has_enrolments');
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    expect(await findMyItemPage(t.db, request)).toBeUndefined();
  });

  it('keeps the package for restore but refuses to edit a deleted course', async () => {
    const { courseId, itemId, pageId } = await packed();
    const { revision, modules } = await read(courseId);
    const item = { id: itemId, title: 'Edited', description: null, content: packaged(pageId) };
    const saved = {
      courseId,
      revision,
      modules: [{ id: modules[0].id, title: 'M', items: [item] }],
    };
    expect(await deleteCourse(t.db, actor(), courseId)).toBe('deleted');
    expect(await packagesOf(courseId)).toMatchObject([{ itemId }]);
    expect(await saveCourseModules(t.db, actor(), saved)).toEqual({ status: 'not_found' });
  });

  it('keeps what is written, also when the next package comes', async () => {
    const { courseId, itemId, pageId, now } = await packed();
    expect(await now()).toMatchObject({ kind: 'scorm', pageId, title: 'Read this page' });
    await upload(courseId, { itemId });
    expect(await now()).toMatchObject({ kind: 'scorm', pageId });
  });

  it('refuses a cmi5 replacement without losing the written page', async () => {
    const { courseId, itemId, pageId, now } = await packed();
    await expect(seedCmi5Package(t.db, org, courseId, { target: { itemId } })).rejects.toThrow(
      'the package was refused: no_place',
    );
    expect(await now()).toMatchObject({ kind: 'scorm', pageId });
  });

  it('can get another page, and be a page alone and back again', async () => {
    const { pageId, now, send } = await packed();
    const next = await seedPage(t.db, org);
    expect(await send(packaged(next.pageId))).toMatchObject({ status: 'saved' });
    expect(await now()).toMatchObject({ kind: 'scorm', pageId: next.pageId });
    const alone = { ...packaged(pageId), kind: 'page', completionRule: 'on_confirm' } as const;
    expect(await send(alone)).toMatchObject({ status: 'saved' });
    expect(await now()).toMatchObject({ kind: 'page', pageId });
    expect(await send(packaged(pageId))).toMatchObject({ status: 'saved' });
  });

  it('is refused for a lesson that no package was uploaded to', async () => {
    const { courseId, link } = await aModule();
    const { pageId } = await seedPage(t.db, org);
    const item = { id: link, title: 'Page', description: null, content: packaged(pageId) };
    const { revision, modules } = await read(courseId);
    const module = { id: modules[0].id, title: 'M', items: [item] };
    const save = (items: SentItem[]) =>
      saveCourseModules(t.db, actor(), { courseId, revision, modules: [{ ...module, items }] });
    expect(await save([item])).toEqual({ status: 'no_package' });
    const { id: _id, ...fresh } = item;
    expect(await save([fresh])).toEqual({ status: 'no_package' });
  });

  it('gets a page of its own when the one named belongs to another lesson', async () => {
    const { pageId, now, send } = await packed();
    const other = await packed();
    expect(await send(packaged(other.pageId))).toMatchObject({ status: 'saved' });
    const own = (await now())?.pageId;
    expect([pageId, other.pageId]).not.toContain(own);
    expect((await findPage(t.db, org, own ?? ''))?.doc).toEqual(
      (await findPage(t.db, org, other.pageId))?.doc,
    );
  });

  it('is swept with its lesson: the page a month later, the files at once', async () => {
    const { courseId, pageId } = await packed();
    const course = eq(courses.id, courseId);
    await t.db.update(schema.lessonPages).set({ updatedAt: new Date(0) });
    await sweepPages(t.db);
    expect(await findPage(t.db, org, pageId)).toBeDefined();
    await t.db.delete(courses).where(course);
    await sweepPages(t.db);
    expect(await findPage(t.db, org, pageId)).toBeUndefined();
    expect(await packagesOf(courseId)).toEqual([]);
  });
});

describe('a package for an item', () => {
  it('takes the place of what it was, under the same id and title', async () => {
    const { courseId, link } = await aModule();
    expect(await upload(courseId, { itemId: link })).toMatchObject({ status: 'added' });
    const { revision, modules } = await read(courseId);
    expect(revision).toBe(1);
    expect(modules[0].items).toMatchObject([
      {
        id: link,
        title: 'Page',
        kind: 'scorm',
        contentUrl: null,
        completionRule: 'content_reports',
      },
    ]);
  });

  it('cannot change the kind of one people have started, only its version', async () => {
    const { courseId, module, link } = await aModule();
    const played = await seedItem(t.db, module, 1, SCORM_ITEM);
    const enrolment = await seedEnrolment(t.db, org);
    const mine = { organisationId: org, enrolmentId: enrolment.id };
    await t.db.insert(attempts).values([
      { ...mine, itemId: link, number: 2 },
      { ...mine, itemId: played, number: 3 },
    ]);
    expect(await upload(courseId, { itemId: link })).toEqual({ status: 'kind_in_use' });
    expect(await upload(courseId, { itemId: played })).toMatchObject({ status: 'added' });
  });
});

describe('a place that is not there', () => {
  it('is a module or an item of another course, or one that was removed', async () => {
    const mine = await aModule();
    const other = await aModule();
    const removed = { ...SCORM_ITEM, organisationId: org, courseId: mine.courseId, position: 0 };
    const [gone] = await t.db
      .insert(courseItems)
      .values({ ...removed, removedAt: new Date() })
      .returning();
    for (const target of [
      { moduleId: other.moduleId },
      { itemId: other.link },
      { itemId: gone.id },
      { itemId: mine.courseId },
    ]) {
      expect(await upload(mine.courseId, target)).toEqual({ status: 'no_place' });
    }
    expect((await read(mine.courseId)).revision).toBe(0);
  });

  it('is the course itself, once it is made of modules', async () => {
    const { courseId } = await aModule();
    expect(await upload(courseId)).toEqual({ status: 'has_modules' });
  });

  it('is any course of another organisation', async () => {
    const elsewhere = await seedOrganisation(t.db);
    const courseId = await seedCourse(t.db, elsewhere, EMPTY);
    expect(await upload(courseId, { itemId: courseId })).toEqual({ status: 'not_found' });
  });
});

describe('a course that was never divided', () => {
  it('takes a package for its only item, which is the course', async () => {
    const courseId = await seedCourse(t.db, org, LINK_CONTENT);
    expect(await upload(courseId, { itemId: courseId })).toMatchObject({
      status: 'added',
      package: { itemId: null, version: 1 },
    });
    const [course] = await t.db.select().from(courses).where(eq(courses.id, courseId));
    expect(course).toMatchObject({ kind: 'scorm', hasModules: false });
  });

  it('has no module to add to, and no other item', async () => {
    const courseId = await seedCourse(t.db, org, LINK_CONTENT);
    expect(await upload(courseId, { moduleId: courseId })).toEqual({ status: 'not_divided' });
    const itemId = crypto.randomUUID();
    expect(await upload(courseId, { itemId })).toEqual({ status: 'no_place' });
  });
});

describe('the title of an item made from a package', () => {
  it.each([
    ['  Pricing\n\tgame ', 'Pricing game'],
    ['\u0000\u2028', 'SCORM package'],
    ['', 'SCORM package'],
    ['a'.repeat(300), 'a'.repeat(200)],
    [`a${'😀'.repeat(300)}`, `a${'😀'.repeat(99)}`],
  ])('is one line that fits (%j)', (title, expected) => {
    expect(itemTitle(title, 'scorm')).toBe(expected);
  });
});
