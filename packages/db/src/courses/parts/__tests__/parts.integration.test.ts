import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, stored, unnamed } from '../../../__tests__/course-seeds.js';
import {
  COACH_ITEM,
  SCORM_ITEM,
  seedItem,
  seedModule,
  type SeededModule,
  storedModules,
  VIDEO_ITEM,
} from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { seedCourseFile } from '../../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../../company-storage.js';
import * as schema from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { addCourseParts, type CourseParts } from '../index.js';

const { attempts, auditEvents, courseModules, lessonPages, organisations, scormPackages } = schema;
const { MAX_COURSE_ITEMS, MAX_COURSE_MODULES, MAX_MODULE_ITEMS } = schema;
const EMPTY = {
  kind: null,
  contentUrl: null,
  completionRule: null,
  hasModules: true,
  published: false,
};

let t: OpenTestDb;
let org: string;
/** The course that gets the parts, and the one they come from. */
let into: SeededModule;
let from: SeededModule;

const aModule = async (changes = {}, organisationId = org) => {
  const courseId = await seedCourse(t.db, organisationId, { ...EMPTY, ...changes });
  return seedModule(t.db, { organisationId, courseId });
};

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  into = await aModule();
  from = await aModule();
});
afterAll(() => t.close());

async function add(changes: Partial<CourseParts>) {
  const fromCourseId = changes.fromCourseId ?? from.courseId;
  const source = await stored.course(t.db, fromCourseId);
  return addCourseParts(t.db, unnamed(org), {
    courseId: into.courseId,
    moduleId: into.id,
    revision: 0,
    wasPublished: false,
    fromCourseId,
    // As it is now, unless a test says what was seen before.
    fromRevision: source.modulesRevision,
    moduleIds: [],
    itemIds: [],
    ...changes,
  });
}
const modulesOf = (courseId: string) => storedModules.modulesOf(t.db, courseId);
const outline = async (courseId: string) => {
  const items = await storedModules.itemsOf(t.db, courseId);
  return (await modulesOf(courseId)).map(({ id, title }) => [
    title,
    ...items.filter(({ moduleId }) => moduleId === id).map((item) => item.title),
  ]);
};
const usedBytes = async () => {
  const rows = t.db.select({ bytes: companyStorageBytes }).from(organisations);
  return (await rows.where(eq(organisations.id, org)))[0].bytes;
};

describe('parts of another course', () => {
  it('leave the groups of that course there, so everybody does the lesson together', async () => {
    const { organisationId, courseId } = from;
    const [set] = await t.db
      .insert(schema.courseGroupSets)
      .values({ organisationId, courseId, name: 'Classes' })
      .returning();
    const groups = { groupMode: 'apart', groupSetId: set.id } as const;
    const itemId = await seedItem(t.db, from, 0, { title: 'Words', ...groups });
    expect(await add({ itemIds: [itemId] })).toMatchObject({ status: 'added' });
    const [copied] = await storedModules.itemsOf(t.db, into.courseId);
    expect(copied).toMatchObject({ title: 'Words', groupMode: null, groupSetId: null });
  });

  it('open on the same day, and a lesson without its module on that of the module', async () => {
    const at = new Date('2027-03-01T09:00:00Z');
    await t.db.update(courseModules).set({ opensAt: at }).where(eq(courseModules.id, from.id));
    const plain = await seedItem(t.db, from, 0, { title: 'Plain' });
    const dated = await seedItem(t.db, from, 1, { title: 'Dated', opensAfterDays: 7 });
    const day = (date: string) => ({ opensAt: new Date(`${date}T09:00:00Z`) });
    const early = await seedItem(t.db, from, 2, { title: 'Early', ...day('2027-02-01') });
    const late = await seedItem(t.db, from, 3, { title: 'Late', ...day('2027-04-01') });
    const whole = await seedModule(t.db, from, 1, 'Whole');
    await t.db
      .update(courseModules)
      .set({ opensAfterDays: 3 })
      .where(eq(courseModules.id, whole.id));
    await seedItem(t.db, whole, 0, { title: 'Inside' });
    expect(
      await add({ moduleIds: [whole.id], itemIds: [plain, dated, early, late] }),
    ).toMatchObject({
      status: 'added',
    });
    const [, copied] = await modulesOf(into.courseId);
    expect(copied).toMatchObject({ title: 'Whole', opensAt: null, opensAfterDays: 3 });
    const items = await storedModules.itemsOf(t.db, into.courseId);
    const opening = new Map(items.map((one) => [one.title, [one.opensAt, one.opensAfterDays]]));
    expect(opening).toEqual(
      new Map([
        ['Plain', [at, null]],
        ['Dated', [null, 7]],
        ['Early', [at, null]],
        ['Late', [day('2027-04-01').opensAt, null]],
        ['Inside', [null, null]],
      ]),
    );
  });

  it('wait for what was copied with them, and for nothing of the course they leave', async () => {
    const left = await seedItem(t.db, from, 0, { title: 'Left' });
    const whole = await seedModule(t.db, from, 1, 'Whole');
    const first = await seedItem(t.db, whole, 0, { title: 'First' });
    const alone = await seedItem(t.db, from, 1, { title: 'Alone' });
    const after = (...lessons: string[]) => ({
      opensWhen: { match: 'all' as const, conditions: lessons.map((lesson) => ({ lesson })) },
    });
    const { courseItems } = schema;
    await t.db.update(courseItems).set(after(left, first)).where(eq(courseItems.id, alone));
    await t.db.update(courseModules).set(after(left)).where(eq(courseModules.id, whole.id));
    await add({ moduleIds: [whole.id], itemIds: [alone] });
    expect((await modulesOf(into.courseId)).at(-1)).toMatchObject({ opensWhen: null });
    const items = await storedModules.itemsOf(t.db, into.courseId);
    const copyOf = (name: string) => items.find(({ title }) => title === name);
    expect(copyOf('Alone')?.opensWhen).toEqual(after(copyOf('First')!.id).opensWhen);
  });

  it('stay for the same people, those of their module when they leave it', async () => {
    const whole = await seedModule(t.db, from, 1, 'Whole');
    const alone = await seedItem(t.db, whole, 0, { title: 'Alone' });
    const opensFor = { match: 'all' as const, conditions: [{ group: randomUUID() }] };
    await t.db.update(courseModules).set({ opensFor }).where(eq(courseModules.id, whole.id));
    await add({ itemIds: [alone] });
    const [copied] = await storedModules.itemsOf(t.db, into.courseId);
    expect(copied).toMatchObject({ title: 'Alone', opensFor });
  });

  it('keep both rules, and do not leave a module whose rule does not fit with theirs', async () => {
    const whole = await seedModule(t.db, from, 1, 'Whole');
    const alone = await seedItem(t.db, whole, 0, { title: 'Alone' });
    const [mine, ofModule, other] = [1, 2, 3].map(() => ({ group: randomUUID() }));
    const all = (...conditions: object[]) => ({ opensFor: { match: 'all', conditions } as never });
    const { courseItems } = schema;
    await t.db.update(courseItems).set(all(mine)).where(eq(courseItems.id, alone));
    await t.db.update(courseModules).set(all(ofModule)).where(eq(courseModules.id, whole.id));
    expect(await add({ itemIds: [alone] })).toMatchObject({ status: 'added' });
    const [copied] = await storedModules.itemsOf(t.db, into.courseId);
    expect(copied).toMatchObject(all(mine, ofModule));
    const any = { opensFor: { match: 'any' as const, conditions: [ofModule, other] } };
    await t.db.update(courseModules).set(any).where(eq(courseModules.id, whole.id));
    expect(await add({ itemIds: [alone], revision: 1 })).toEqual({ status: 'rules_apart' });
    expect(await add({ moduleIds: [whole.id], revision: 1 })).toMatchObject({ status: 'added' });
  });

  it('go after what is there: modules as modules, lessons in the module named', async () => {
    await seedItem(t.db, into, 0, { title: 'Mine' });
    const first = await seedItem(t.db, from, 0, { title: 'First' });
    await seedItem(t.db, from, 1, { title: 'Left' });
    const later = await seedModule(t.db, from, 1, 'Later');
    await seedItem(t.db, later, 1, { title: 'B' });
    await seedItem(t.db, later, 0, { title: 'A' });
    const before = await outline(from.courseId);

    const result = await add({ moduleIds: [later.id], itemIds: [first] });
    expect(result).toMatchObject({ status: 'added', course: { revision: 1 } });
    expect(await outline(into.courseId)).toEqual([
      ['Module 1', 'Mine', 'First'],
      ['Later', 'A', 'B'],
    ]);
    expect(await outline(from.courseId)).toEqual(before);
    expect(await stored.course(t.db, from.courseId)).toMatchObject({ modulesRevision: 0 });
  });

  it('bring the texts an author wrote before a lesson and after a module', async () => {
    await t.db
      .update(courseModules)
      .set({ textBelow: 'Well done' })
      .where(eq(courseModules.id, from.id));
    await seedItem(t.db, from, 0, { title: 'First', textAbove: 'Start here' });
    expect(await add({ moduleIds: [from.id] })).toMatchObject({ status: 'added' });
    const [, copied] = await modulesOf(into.courseId);
    expect(copied.textBelow).toBe('Well done');
    const [lesson] = await storedModules.itemsOf(t.db, into.courseId);
    expect(lesson.textAbove).toBe('Start here');
  });

  it('keep whether they are optional and hidden, and come along once', async () => {
    await seedItem(t.db, into, 0);
    const hidden = await seedModule(t.db, from, 1, 'Hidden');
    await t.db.update(courseModules).set({ hidden: true }).where(eq(courseModules.id, hidden.id));
    const one = await seedItem(t.db, hidden, 0, { title: 'One', optional: true });
    // Chosen with its module and by itself.
    await add({ moduleIds: [hidden.id], itemIds: [one] });
    expect((await modulesOf(into.courseId)).map((module) => module.hidden)).toEqual([false, true]);
    const copies = async () =>
      (await storedModules.itemsOf(t.db, into.courseId)).filter(({ title }) => title === 'One');
    expect(await copies()).toMatchObject([{ optional: true, hidden: false }]);

    // By itself it would be seen in a module that learners see.
    await add({ itemIds: [one], revision: 1 });
    expect((await copies()).filter((item) => item.hidden)).toHaveLength(1);
  });

  it('bring nothing of the people of the other course', async () => {
    const enrolment = await seedEnrolment(t.db, org, EMPTY);
    const { id: enrolmentId, organisationId, courseId } = enrolment;
    const module = await seedModule(t.db, { organisationId, courseId });
    const itemId = await seedItem(t.db, module);
    // The first is that of the course itself.
    await t.db.insert(attempts).values({ enrolmentId, organisationId, itemId, number: 2 });
    const result = await add({ fromCourseId: courseId, moduleIds: [module.id] });
    const copies = await storedModules.itemsOf(t.db, into.courseId);
    expect(result.status).toBe('added');
    expect(await t.db.$count(attempts, eq(attempts.itemId, copies[0].id))).toBe(0);
    expect(await t.db.$count(attempts, eq(attempts.itemId, itemId))).toBe(1);
  });

  it('are on record with the course they came from', async () => {
    await seedItem(t.db, from);
    await add({ moduleIds: [from.id] });
    const events = await t.db
      .select({ action: auditEvents.action, details: auditEvents.details })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, into.courseId));
    expect(events).toMatchObject([
      {
        action: 'course.modules_changed',
        details: { modulesAdded: '1', itemsAdded: '1', copiedFrom: from.courseId },
      },
    ]);
  });
});

describe('what the lessons play', () => {
  it('is a page of their own, and the same stored files', async () => {
    const { pageId } = await seedPage(t.db, org);
    const page = await seedItem(t.db, from, 0, { ...PAGE_ITEM, pageId });
    const scorm = await seedItem(t.db, from, 1, SCORM_ITEM);
    const { storagePrefix } = await seedScormPackage(t.db, org, from.courseId, {
      target: { itemId: scorm },
    });
    const before = await usedBytes();
    await add({ itemIds: [page, scorm] });

    const copies = await storedModules.itemsOf(t.db, into.courseId);
    const copiedPage = copies[0].pageId ?? '';
    expect(copiedPage).not.toBe(pageId);
    expect(await t.db.$count(lessonPages, eq(lessonPages.id, copiedPage))).toBe(1);
    const packages = t.db.select().from(scormPackages);
    expect(await packages.where(eq(scormPackages.courseId, into.courseId))).toMatchObject([
      { itemId: copies[1].id, storagePrefix, version: 1 },
    ]);
    expect(await usedBytes()).toBe(before);
  });

  it('can be all of a course without modules', async () => {
    const ladders = await seedCourse(t.db, org, { title: 'Ladders' });
    await seedScormPackage(t.db, org, ladders);
    const film = await seedCourse(t.db, org, { title: 'Film' });
    const video = await seedCourseFile(t.db, org, film);
    await add({ fromCourseId: ladders, itemIds: [ladders] });
    await add({ fromCourseId: film, itemIds: [film], revision: 1 });
    const copies = await storedModules.itemsOf(t.db, into.courseId);
    expect(copies).toMatchObject([
      { title: 'Ladders', kind: 'scorm' },
      { title: 'Film', kind: 'video', videoId: video.id },
    ]);
    const ofItem = eq(scormPackages.itemId, copies[0].id);
    expect(await t.db.$count(scormPackages, ofItem)).toBe(1);
  });
});

describe('nothing is added', () => {
  const nothingFrom = async (changes: Partial<CourseParts>) => {
    const before = [await outline(into.courseId), await t.db.$count(auditEvents)];
    const result = await add(changes);
    expect([await outline(into.courseId), await t.db.$count(auditEvents)]).toEqual(before);
    return result;
  };

  it('from a course of another company, a deleted one or the course itself', async () => {
    const other = await seedOrganisation(t.db);
    const theirs = await aModule({}, other);
    const item = await seedItem(t.db, theirs);
    const gone = await aModule();
    await seedItem(t.db, gone);
    await deleteCourse(t.db, unnamed(org), gone.courseId);
    for (const fromCourseId of [theirs.courseId, gone.courseId, into.courseId]) {
      const result = await nothingFrom({ fromCourseId, itemIds: [item] });
      expect(result).toEqual({ status: 'source_not_found' });
    }
    // Their lesson named with a course of ours.
    expect(await nothingFrom({ itemIds: [item] })).toEqual({ status: 'source_changed' });
    const wrongWay = { courseId: theirs.courseId, moduleIds: [from.id] };
    expect(await nothingFrom(wrongWay)).toEqual({ status: 'not_found' });
  });

  it('when one of the two courses changed since, or learners would get it unasked', async () => {
    await seedItem(t.db, from);
    const moduleIds = [from.id];
    expect(await nothingFrom({ moduleIds, revision: 3 })).toEqual({ status: 'modules_changed' });
    expect(await nothingFrom({ moduleIds, fromRevision: 30 })).toEqual({
      status: 'source_changed',
    });
    into = await aModule({ published: true });
    expect(await nothingFrom({ moduleIds })).toEqual({ status: 'published_meanwhile' });
    expect(await add({ moduleIds, wasPublished: true })).toMatchObject({ status: 'added' });
  });

  it('of a lesson that was taken out, or that only works as a whole course', async () => {
    const gone = { moduleId: null, removedAt: new Date() };
    const removed = await seedItem(t.db, from, 0, gone);
    const coach = await seedItem(t.db, from, 1, COACH_ITEM);
    expect(await nothingFrom({ itemIds: [removed] })).toEqual({ status: 'source_changed' });
    expect(await nothingFrom({ itemIds: [coach] })).toMatchObject({
      status: 'not_openable',
      item: { title: COACH_ITEM.title },
    });
  });

  it('that leaves learners without a lesson that counts, or a video without its length', async () => {
    const optional = await seedItem(t.db, from, 0, { optional: true });
    expect(await nothingFrom({ itemIds: [optional] })).toEqual({ status: 'required_lesson' });
    const video = await seedItem(t.db, from, 1, { ...VIDEO_ITEM, durationSeconds: null });
    into = await aModule({ published: true });
    await seedItem(t.db, into);
    const live = { itemIds: [video], wasPublished: true };
    expect(await nothingFrom(live)).toEqual({ status: 'not_launchable' });
  });

  it('that does not fit', async () => {
    const item = await seedItem(t.db, from);
    for (let at = 0; at < MAX_MODULE_ITEMS; at += 1) {
      await seedItem(t.db, into, at);
    }
    expect(await nothingFrom({ itemIds: [item] })).toEqual({ status: 'module_full' });
    for (let at = 1; at < MAX_COURSE_MODULES; at += 1) {
      await seedModule(t.db, into, at);
    }
    expect(await nothingFrom({ moduleIds: [from.id] })).toEqual({ status: 'modules_full' });
    expect(await nothingFrom({ itemIds: [item], moduleId: from.id })).toEqual({
      status: 'no_place',
    });
  });

  it('that would be more lessons than a course holds', async () => {
    const item = await seedItem(t.db, from);
    const rest = [await seedModule(t.db, into, 1), await seedModule(t.db, into, 2)];
    for (let at = 0; at < MAX_COURSE_ITEMS; at += 1) {
      await seedItem(t.db, rest[at % 2], Math.floor(at / 2));
    }
    expect(await nothingFrom({ itemIds: [item] })).toEqual({ status: 'course_full' });
    expect(await nothingFrom({ moduleIds: [from.id] })).toEqual({ status: 'course_full' });
  });

  it('of a package with an order that the course has already', async () => {
    const itemId = await seedItem(t.db, from, 0, SCORM_ITEM);
    await seedScormPackage(t.db, org, from.courseId, {
      target: { itemId },
      lessonOrder: { identifier: 'B', rule: { id: 'A' } },
    });
    expect(await add({ itemIds: [itemId] })).toMatchObject({ status: 'added' });
    expect(await nothingFrom({ itemIds: [itemId], revision: 1 })).toEqual({
      status: 'ordered_package_already_in_course',
    });
  });
});
