import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../../__tests__/course-seeds.js';
import { seedLtiTool } from '../../../__tests__/lti-seeds.js';
import {
  COACH_ITEM,
  LINK_ITEM,
  removalOf,
  seedItem,
  seedModule,
  storedModules,
  toolItem,
} from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../../__tests__/page-seeds.js';
import { auditAbout, seedActor } from '../../../__tests__/people.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { type AuditActor } from '../../../audit.js';
import { findPage, savePage, sweepPages } from '../../../lesson-pages/index.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { markComplete } from '../../completion-mark.js';
import { deleteCourse } from '../../delete.js';
import {
  deleteOldItems,
  findCourseModules,
  listRemovedItems,
  restoreItem,
  saveCourseModules,
} from '../index.js';
import { placePackage } from '../packages.js';

const { attempts, courseItems, courses, enrolments, organisations, scormPackages } = schema;
const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false };

let t: OpenTestDb;
let org: string;
let author: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  author = await seedActor(t.db, org, 'author');
});

const read = async (courseId: string) => (await findCourseModules(t.db, org, courseId))!;
const titlesOf = async (courseId: string) =>
  (await read(courseId)).modules.map(({ title, items }) => [title, items.map((i) => i.title)]);
const list = (courseId: string, more: object = {}) =>
  listRemovedItems(t.db, { organisationId: org, courseId, limit: 10, ...more });
/** Brings one back, as someone who sees the removal there is. */
const restore = async (courseId: string, itemId: string, wasPublished = false) =>
  restoreItem(t.db, author, {
    courseId,
    itemId,
    removal: await removalOf(t.db, itemId),
    wasPublished,
  });

/** Two modules: "Basics" with A and B, and "Practice" with C. */
async function seeded() {
  const courseId = await seedCourse(t.db, org, { ...EMPTY, title: 'Ladders' });
  const course = { organisationId: org, courseId };
  const basics = await seedModule(t.db, course, 0, 'Basics');
  const practice = await seedModule(t.db, course, 1, 'Practice');
  const a = await seedItem(t.db, basics, 0, { title: 'A' });
  const b = await seedItem(t.db, basics, 1, { title: 'B' });
  const c = await seedItem(t.db, practice, 0, { title: 'C' });
  return { courseId, basics, practice, a, b, c };
}

/** Saves the course without these items, as an author does who takes them out. */
async function takeOut(courseId: string, ...ids: string[]) {
  const { revision, modules } = await read(courseId);
  const kept = modules.map(({ id, title, items }) => ({
    id,
    title: title ?? '',
    items: items
      .filter((item) => !ids.includes(item.id))
      .map((item) => ({ id: item.id, title: item.title, description: null })),
  }));
  const saved = await saveCourseModules(t.db, author, { courseId, revision, modules: kept });
  expect(saved.status).toBe('saved');
}

describe('a lesson that leaves a module that is for some people', () => {
  const rule = (match: 'all' | 'any', ...groups: string[]) => ({
    opensFor: { match, conditions: groups.map((group) => ({ group })) },
  });
  const [one, two, three] = [1, 2, 3].map(() => crypto.randomUUID());
  const { courseModules } = schema;
  /** "B" comes back after it was taken out of a module with this rule. */
  async function back(ofModule: object, own: object = {}) {
    const { courseId, basics, b } = await seeded();
    await t.db.update(courseModules).set(ofModule).where(eq(courseModules.id, basics.id));
    if (Object.keys(own).length > 0) {
      await t.db.update(courseItems).set(own).where(eq(courseItems.id, b));
    }
    await takeOut(courseId, b);
    expect((await restore(courseId, b)).status).toBe('restored');
    const [item] = await t.db.select().from(courseItems).where(eq(courseItems.id, b));
    return item;
  }

  it('keeps that rule with its own', async () => {
    expect(await back(rule('any', one, two))).toMatchObject({
      ...rule('any', one, two),
      hidden: false,
    });
    expect(await back(rule('all', one), rule('all', two))).toMatchObject(rule('all', two, one));
  });

  it('comes back hidden when the two do not fit in one', async () => {
    const item = await back(rule('any', one, two), rule('all', three));
    expect(item).toMatchObject({ ...rule('all', three), hidden: true });
  });
});

/** Someone who finished these items of a course. */
async function finished(courseId: string, ...itemIds: string[]) {
  const userId = await seedPerson(t.db, org);
  const [enrolment] = await t.db
    .insert(enrolments)
    .values({ organisationId: org, userId, courseId })
    .returning();
  const mine = { organisationId: org, enrolmentId: enrolment.id };
  const done = { progress: 1, completedAt: new Date() };
  await t.db
    .insert(attempts)
    .values([mine, ...itemIds.map((itemId, i) => ({ ...mine, ...done, itemId, number: i + 2 }))]);
  return {
    userId,
    enrolmentId: enrolment.id,
    course: async () =>
      (
        await t.db
          .select()
          .from(attempts)
          .where(and(eq(attempts.enrolmentId, enrolment.id), eq(attempts.number, 1)))
      )[0],
  };
}

const ago = (itemId: string, days: number) =>
  t.db
    .update(courseItems)
    .set({ removedAt: sql`now() - make_interval(days => ${days}) - interval '1 minute'` })
    .where(eq(courseItems.id, itemId));

describe('the lessons taken out of a course', () => {
  it('are listed, the last one first, also when nobody started them', async () => {
    const { courseId, a, b } = await seeded();
    await finished(courseId, a);
    await takeOut(courseId, a);
    await takeOut(courseId, b);
    const { items } = (await list(courseId))!;
    expect(items).toMatchObject([
      { id: b, title: 'B', kind: 'link', started: false },
      { id: a, title: 'A', kind: 'link', started: true },
    ]);
    const days = (items[0].keptUntil.getTime() - items[0].removedAt.getTime()) / 86_400_000;
    expect(days).toBe(30);
  });

  it('are listed page by page', async () => {
    const { courseId, a, b, c } = await seeded();
    await takeOut(courseId, a, b, c);
    const first = (await list(courseId, { limit: 2 }))!;
    const second = (await list(courseId, { limit: 2, after: first.next }))!;
    const ids = [...first.items, ...second.items].map(({ id }) => id);
    expect(ids.toSorted()).toEqual([a, b, c].toSorted());
    expect(second.next).toBeNull();
  });

  it('go on after the lesson a page ended with, also when that one is back since', async () => {
    const { courseId, a, b, c } = await seeded();
    for (const id of [a, b, c]) {
      await takeOut(courseId, id);
    }
    const first = (await list(courseId, { limit: 1 }))!;
    expect((await restore(courseId, c)).status).toBe('restored');
    const second = (await list(courseId, { limit: 2, after: first.next }))!;
    expect(second.items.map(({ id }) => id)).toEqual([b, a]);
  });

  it('are listed for 30 days, and only to those of the company, while the course is there', async () => {
    const { courseId, a, b } = await seeded();
    await takeOut(courseId, a, b);
    await ago(a, 30);
    await ago(b, 29);
    expect((await list(courseId))!.items.map(({ id }) => id)).toEqual([b]);
    const other = await seedOrganisation(t.db);
    expect(await list(courseId, { organisationId: other })).toBeUndefined();
    await deleteCourse(t.db, author, courseId);
    expect(await list(courseId)).toBeUndefined();
  });
});

describe('a lesson brought back', () => {
  it('goes to the end of the last module, with all it had', async () => {
    const { courseId, basics } = await seeded();
    const { pageId } = await seedPage(t.db, org);
    const written = await seedItem(t.db, basics, 2, { ...PAGE_ITEM, title: 'Page', pageId });
    const packaged = await seedItem(t.db, basics, 3, {
      kind: 'scorm',
      title: 'Package',
      contentUrl: null,
      completionRule: 'content_reports',
    });
    await seedScormPackage(t.db, org, courseId, { target: { itemId: packaged } });
    await takeOut(courseId, written, packaged);

    const { revision } = await read(courseId);
    const back = await restore(courseId, written);
    expect(back).toMatchObject({ status: 'restored', course: { revision: revision + 1 } });
    await restore(courseId, packaged);
    expect(await titlesOf(courseId)).toEqual([
      ['Basics', ['A', 'B']],
      ['Practice', ['C', 'Page', 'Package']],
    ]);
    const items = (await read(courseId)).modules[1].items;
    expect(items).toMatchObject([{}, { id: written, pageId }, { id: packaged, kind: 'scorm' }]);
    expect(await t.db.$count(scormPackages, eq(scormPackages.itemId, packaged))).toBe(1);
    expect((await list(courseId))!.items).toEqual([]);
    expect((await auditAbout(t.db, courseId)).at(-1)).toMatchObject({
      action: 'course.item_restored',
      details: { itemId: packaged },
    });
  });

  it('gets a module when the course has none left', async () => {
    const { courseId, c } = await seeded();
    const { revision } = await read(courseId);
    await saveCourseModules(t.db, author, { courseId, revision, modules: [] });
    expect(await restore(courseId, c)).toMatchObject({ status: 'restored' });
    expect(await titlesOf(courseId)).toEqual([['Ladders', ['C']]]);
  });

  it('counts again with the work people did, and unfinishes nobody', async () => {
    const { courseId, a, b, c } = await seeded();
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    const [some, all] = [await finished(courseId, a), await finished(courseId, b, c)];
    await takeOut(courseId, a);
    expect(await some.course()).toMatchObject({ progress: 0, completedAt: null });
    expect((await all.course()).completedAt).toBeInstanceOf(Date);

    await restore(courseId, a, true);
    expect((await some.course()).progress).toBeCloseTo(1 / 3);
    expect((await all.course()).completedAt).toBeInstanceOf(Date);
    const scores = await t.db.select().from(attempts).where(eq(attempts.itemId, a));
    expect(scores).toMatchObject([{ progress: 1, completedAt: expect.any(Date) }]);
  });

  it('leaves a course that was marked as completed by hand as it is, and counts its lessons', async () => {
    const { courseId, a } = await seeded();
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    const { userId, course } = await finished(courseId, a);
    const [day, reason] = ['2026-12-01', 'Done in class'];
    await markComplete(t.db, author, { courseId, userId, day, reason });

    const enrolment = async () =>
      (await t.db.select().from(enrolments).where(eq(enrolments.userId, userId)))[0];
    const marked = await enrolment();
    await takeOut(courseId, a);
    expect(await course()).toMatchObject({ progress: 0, completedAt: null });
    await restore(courseId, a, true);

    expect(await enrolment()).toEqual(marked);
    expect(marked.completedReason).toBe(reason);
    expect(await course()).toMatchObject({ progress: expect.closeTo(1 / 3), completedAt: null });
  });

  describe('that was taken out again since it was seen', () => {
    const rename = async (courseId: string, itemId: string, title: string) => {
      const { revision, modules } = await read(courseId);
      const renamed = modules.map((module) => ({
        id: module.id,
        title: module.title ?? '',
        items: module.items.map(({ id, title: before }) => ({
          ...{ id, description: null, title: id === itemId ? title : before },
        })),
      }));
      const change = { courseId, revision, modules: renamed };
      expect((await saveCourseModules(t.db, author, change)).status).toBe('saved');
    };
    const seenOf = async (courseId: string) => (await list(courseId))!.items[0].removal;

    it('stays out, and nothing changes; the one there is now comes back with its new name', async () => {
      const { courseId, a } = await seeded();
      await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
      await takeOut(courseId, a);
      const seen = await seenOf(courseId);
      expect((await restore(courseId, a, true)).status).toBe('restored');
      await rename(courseId, a, 'Not for learners yet');
      await takeOut(courseId, a);
      const before = [await read(courseId), await auditAbout(t.db, courseId)];

      const answer = await restoreItem(t.db, author, {
        courseId,
        itemId: a,
        removal: seen,
        wasPublished: true,
      });

      expect(answer).toEqual({ status: 'removed_again' });
      expect([await read(courseId), await auditAbout(t.db, courseId)]).toEqual(before);
      expect((await list(courseId))!.items).toMatchObject([{ title: 'Not for learners yet' }]);

      const place = { courseId, itemId: a, removal: await seenOf(courseId), wasPublished: true };
      expect((await restoreItem(t.db, author, place)).status).toBe('restored');
      expect((await titlesOf(courseId)).flat(2)).toContain('Not for learners yet');
      // Someone who gets no answer asks again.
      expect(await restoreItem(t.db, author, place)).toEqual({ status: 'item_not_found' });
    });

    it('stays out when nobody says which removal they saw', async () => {
      const { courseId, a } = await seeded();
      await takeOut(courseId, a);
      const answer = await restoreItem(t.db, author, { courseId, itemId: a, removal: undefined });
      expect(answer).toEqual({ status: 'removed_again' });
      expect((await list(courseId))!.items).toHaveLength(1);
    });

    it('is told from the one before by a millionth of a second', async () => {
      const { courseId, a } = await seeded();
      await takeOut(courseId, a);
      const at = (micros: string) =>
        t.db
          .update(courseItems)
          .set({
            removedAt: sql`date_trunc('day', now()) + ${`123${micros} microseconds`}::interval`,
          })
          .where(eq(courseItems.id, a));
      await at('456');
      const seen = await seenOf(courseId);
      await at('457');
      const answer = await restoreItem(t.db, author, { courseId, itemId: a, removal: seen });
      expect(answer).toEqual({ status: 'removed_again' });
      expect((await restore(courseId, a)).status).toBe('restored');
    });
  });

  it('comes back once, and only into its own course', async () => {
    const { courseId, a } = await seeded();
    const { courseId: another } = await seeded();
    expect(await restore(courseId, a)).toEqual({ status: 'item_not_found' });
    await takeOut(courseId, a);
    expect(await restore(another, a)).toEqual({ status: 'item_not_found' });
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    const theirs = await restoreItem(t.db, stranger, {
      courseId,
      itemId: a,
      removal: await removalOf(t.db, a),
    });
    expect(theirs).toEqual({ status: 'not_found' });
    expect(await restore(courseId, a)).toMatchObject({ status: 'restored' });
    expect(await restore(courseId, a)).toEqual({ status: 'item_not_found' });
  });

  it('does not come back after 30 days, although people started it', async () => {
    const { courseId, a } = await seeded();
    await finished(courseId, a);
    await takeOut(courseId, a);
    await ago(a, 30);
    expect(await restore(courseId, a)).toEqual({ status: 'item_not_found' });
  });

  it.each([
    ['the last module', 1, schema.MAX_MODULE_ITEMS - 1, 'module_full'],
    ['the course', 0, schema.MAX_COURSE_ITEMS - 2, 'course_full'],
  ] as const)('needs room in %s', async (_where, at, more, status) => {
    const { courseId, basics, practice, a } = await seeded();
    await takeOut(courseId, a);
    // Over what one module may hold, as only the number is looked at.
    const module = [basics, practice][at];
    const rows = Array.from({ length: more }, (_, i) => ({
      ...LINK_ITEM,
      organisationId: org,
      courseId,
      moduleId: module.id,
      position: Math.min(i + 1, schema.MAX_MODULE_ITEMS - 1),
    }));
    await t.db.insert(courseItems).values(rows);
    expect(await restore(courseId, a)).toEqual({ status });
  });

  it('has to be one that learners can open, when the course is published', async () => {
    const { courseId, basics } = await seeded();
    const coach = await seedItem(t.db, basics, 2, { ...COACH_ITEM, title: 'Coach' });
    await takeOut(courseId, coach);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    const item = { id: coach, title: 'Coach' };
    expect(await restore(courseId, coach, true)).toEqual({ status: 'not_openable', item });
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    expect(await restore(courseId, coach)).toMatchObject({ status: 'restored' });
  });

  it('shows learners the text they had, whatever was written since it was taken out', async () => {
    const { courseId, basics } = await seeded();
    const { pageId } = await seedPage(t.db, org, 'Approved copy');
    const id = await seedItem(t.db, basics, 2, { ...PAGE_ITEM, pageId });
    const { revision } = (await findPage(t.db, org, pageId))!;
    const stale = { doc: pageDoc('Stale draft'), pictureIds: [] };
    const save = async () => (await savePage(t.db, org, { id: pageId, revision }, stale)).status;
    expect((await setPublished(t.db, author, courseId, true)).status).toBe('updated');
    expect(await save()).toBe('live');

    await takeOut(courseId, id);
    const whileOut = await save();
    expect((await restore(courseId, id, true)).status).toBe('restored');
    const { doc } = (await findPage(t.db, org, pageId))!;
    expect(JSON.stringify(doc)).toContain('Approved copy');
    expect(JSON.stringify(doc)).not.toContain('Stale draft');
    expect(whileOut).toBe('live');
  });

  it('gets no other content while it is out of the course', async () => {
    const { courseId, a, b } = await seeded();
    await takeOut(courseId, a);
    const place = {
      organisationId: org,
      courseId,
      kind: 'scorm',
      title: 'New',
      target: { itemId: a },
    } as const;
    const uploaded = await t.db.transaction((tx) => placePackage(tx, place));
    expect(uploaded).toEqual({ status: 'no_place' });
    const { revision, modules } = await read(courseId);
    const items = [a, b].map((id) => ({ id, title: 'New', description: null }));
    const sent = { courseId, revision, modules: [{ id: modules[0].id, title: 'Basics', items }] };
    expect((await saveCourseModules(t.db, author, sent)).status).toBe('unknown');
    expect((await list(courseId))!.items).toMatchObject([{ id: a, title: 'A', kind: 'link' }]);
  });

  it('needs the tool it opens, when the course is published', async () => {
    const { courseId, basics } = await seeded();
    const [there, gone] = [await seedLtiTool(t.db, org), await seedLtiTool(t.db, org)];
    const title = 'Tool';
    const first = await seedItem(t.db, basics, 2, { ...toolItem(there.id), title });
    const second = await seedItem(t.db, basics, 3, { ...toolItem(gone.id), title });
    await takeOut(courseId, first, second);
    const { ltiTools } = schema;
    await t.db.update(ltiTools).set({ removedAt: new Date() }).where(eq(ltiTools.id, gone.id));
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    expect(await restore(courseId, first, true)).toMatchObject({ status: 'restored' });
    const item = { id: second, title };
    expect(await restore(courseId, second, true)).toEqual({ status: 'tool_removed', item });
    // In a draft its author can give it another one.
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId));
    expect(await restore(courseId, second)).toMatchObject({ status: 'restored' });
  });

  it('checks the saved launch address against current policy before restoring a live lesson', async () => {
    const { courseId, basics } = await seeded();
    const tool = await seedLtiTool(t.db, org);
    const title = 'Outside practice';
    const contentUrl = 'http://tool.example.test/activity';
    const itemId = await seedItem(t.db, basics, 2, { ...toolItem(tool.id), title, contentUrl });
    await takeOut(courseId, itemId);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    const place = { courseId, itemId, removal: await removalOf(t.db, itemId), wasPublished: true };
    const allows = (url: string) => {
      expect(url).toBe(contentUrl);
      return false;
    };
    expect(await restoreItem(t.db, author, place, allows)).toEqual({
      status: 'not_openable',
      item: { id: itemId, title },
    });
    expect((await list(courseId))?.items).toHaveLength(1);
    expect((await restoreItem(t.db, author, place, () => true)).status).toBe('restored');
  });

  it('needs the length of its video, when the course is published', async () => {
    const { courseId, basics } = await seeded();
    const video = {
      kind: 'video',
      completionRule: 'watched_share',
      completionPercent: 90,
    } as const;
    const id = await seedItem(t.db, basics, 2, { ...video, title: 'Talk' });
    await takeOut(courseId, id);
    await t.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));
    expect(await restore(courseId, id, true)).toEqual({ status: 'not_launchable' });
  });

  it('makes a save from before it fail', async () => {
    const { courseId, a } = await seeded();
    await takeOut(courseId, a);
    const { revision } = await read(courseId);
    await restore(courseId, a);
    const item = { title: 'New', description: null, content: LINK_CONTENT };
    const modules = [{ title: 'New', items: [item] }];
    expect(await saveCourseModules(t.db, author, { courseId, revision, modules })).toEqual({
      status: 'modules_changed',
    });
  });
});

describe('the clean-up of lessons', () => {
  let failed: unknown[] = [];
  const cleanUp = (limit?: number) => deleteOldItems(t.db, (one) => failed.push(one), limit);
  // What the tests before left behind.
  beforeEach(async () => {
    await cleanUp();
    failed = [];
  });
  const isThere = async (courseId: string, id: string) =>
    (await storedModules.itemsOf(t.db, courseId)).some((item) => item.id === id);

  it('takes what nobody started, 30 days after it was taken out, and keeps work', async () => {
    const { courseId, a, b, c } = await seeded();
    await finished(courseId, a);
    await takeOut(courseId, a, b, c);
    await Promise.all([ago(a, 40), ago(b, 30), ago(c, 29)]);
    expect(await cleanUp()).toBe(1);
    const left = await Promise.all([a, b, c].map((id) => isThere(courseId, id)));
    expect(left).toEqual([true, false, true]);
    expect(failed).toEqual([]);
  });

  it('keeps the page of a lesson for as long as the lesson can come back', async () => {
    const { courseId, basics } = await seeded();
    const { pageId } = await seedPage(t.db, org);
    const id = await seedItem(t.db, basics, 2, { ...PAGE_ITEM, pageId });
    await takeOut(courseId, id);
    const { lessonPages } = schema;
    const updatedAt = sql`now() - interval '90 days'`;
    await t.db.update(lessonPages).set({ updatedAt }).where(eq(lessonPages.id, pageId));
    const pages = async () => {
      await sweepPages(t.db);
      return t.db.$count(lessonPages, eq(lessonPages.id, pageId));
    };
    await ago(id, 29);
    expect([await cleanUp(), await pages()]).toEqual([0, 1]);
    await ago(id, 31);
    expect([await cleanUp(), await pages()]).toEqual([1, 0]);
  });

  it('keeps what a closed company took out, and stops at the bound of one run', async () => {
    const { courseId, a, b } = await seeded();
    await takeOut(courseId, a, b);
    await Promise.all([ago(a, 32), ago(b, 31)]);
    const close = (closedAt: Date | null) =>
      t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, org));
    await close(new Date());
    expect(await cleanUp()).toBe(0);
    await close(null);
    expect(await cleanUp(1)).toBe(1);
    expect([await isThere(courseId, a), await isThere(courseId, b)]).toEqual([false, true]);
    expect(await cleanUp(1)).toBe(1);
  });
});
