import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  LINK_CONTENT,
  seedCourse,
  seedEnrolment,
  stored,
  unnamed,
} from '../../../__tests__/course-seeds.js';
import {
  COACH_ITEM,
  type SeededModule,
  seedItem,
  seedModule,
  storedModules,
  VIDEO_ITEM,
} from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, sampleBook, seedPage } from '../../../__tests__/page-seeds.js';
import { seedSignedIn } from '../../../__tests__/people.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { savePage } from '../../../lesson-pages/index.js';
import * as schema from '../../../schema.js';
import { saveCoursePicture } from '../../cover.js';
import { deleteCourse } from '../../delete.js';
import { copyCourse } from '../index.js';

const { courseGlossaries, courseTerms } = schema;
const { auditEvents, coursePictures, courses, enrolments, lessonPages, libraryItems } = schema;
const { MAX_COURSE_ITEMS, MAX_COURSE_MODULES } = schema;
const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const MiB = 1024 * 1024;

let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

async function copied(id: string) {
  const copy = await copyCourse(t.db, unnamed(org), id);
  if (!copy || copy === 'copy_deleted') {
    throw new Error('there was no course to copy');
  }
  return copy.course;
}

const divided = async (changes = {}) => {
  const courseId = await seedCourse(t.db, org, { ...EMPTY, ...changes });
  return { courseId, module: await seedModule(t.db, { organisationId: org, courseId }) };
};
const picture = (size: number) =>
  ({ contentType: 'image/webp', bytes: Buffer.alloc(size, 1) }) as const;

describe('the copy of a course', () => {
  it('gives a certificate for as long as the course does', async () => {
    const { courseCertificateSettings: settings } = schema;
    const settingsOf = (id: string) =>
      t.db.select().from(settings).where(eq(settings.courseId, id));
    const id = await seedCourse(t.db, org);
    expect(await settingsOf((await copied(id)).id)).toEqual([]);
    const given = { courseId: id, organisationId: org, enabled: true, validForMonths: 12 };
    await t.db.insert(settings).values(given);
    const copy = await copied(id);
    expect(await settingsOf(copy.id)).toEqual([{ ...given, courseId: copy.id }]);
    expect(await settingsOf(id)).toEqual([given]);
  });

  it('has no code to join with, and nobody can join it yet', async () => {
    const { courseCatalogSettings: settings } = schema;
    const id = await seedCourse(t.db, org);
    await t.db.insert(settings).values({ courseId: id, organisationId: org, joinCode: 'ABCD2345' });
    const copy = await copied(id);
    expect(await t.db.select().from(settings).where(eq(settings.courseId, copy.id))).toEqual([]);
  });

  it('is a draft with everything its author wrote about it', async () => {
    const about = {
      title: 'Fire safety',
      description: 'Every May',
      objectives: ['Find the exits', 'Use an extinguisher'],
      category: 'Safety',
      coverPhoto: 'desk-forest',
      inOrder: true,
      outlineLayout: 'lessons' as const,
    };
    const id = await seedCourse(t.db, org, { ...about, modulesRevision: 7 });
    const copy = await copied(id);
    expect(copy).toMatchObject({
      ...about,
      ...LINK_CONTENT,
      title: 'Copy of Fire safety',
      published: false,
      modulesRevision: 0,
    });
    expect(copy.id).not.toBe(id);
    expect(await stored.course(t.db, id)).toMatchObject({ ...about, published: true });
  });

  it('explains the same words, and has nothing that was only suggested', async () => {
    const id = await seedCourse(t.db, org);
    const suggestedBy = await seedSignedIn(t.db, org);
    const place = { organisationId: org, courseId: id, suggestedBy, meaning: 'What is left.' };
    const open = { organisationId: org, courseId: id, suggestions: true };
    await t.db.insert(courseGlossaries).values(open);
    await t.db.insert(courseTerms).values([
      { ...place, id: randomUUID(), term: 'Margin', state: 'accepted' },
      { ...place, id: randomUUID(), term: 'Waiting', state: 'waiting' },
      { ...place, id: randomUUID(), term: 'Declined', state: 'declined' },
    ]);
    const copy = await copied(id);
    const terms = await t.db.select().from(courseTerms).where(eq(courseTerms.courseId, copy.id));
    expect(terms).toMatchObject([
      { term: 'Margin', meaning: 'What is left.', state: 'accepted', suggestedBy: null },
    ]);
    expect(await t.db.$count(courseTerms, eq(courseTerms.courseId, id))).toBe(3);
    expect(await t.db.$count(courseGlossaries, eq(courseGlossaries.courseId, copy.id))).toBe(0);
  });

  it('is in no category when it is for new people, so nobody gets it through one', async () => {
    const key = crypto.randomUUID();
    const id = await seedCourse(t.db, org, { category: 'Safety' });
    const plain = await copyCourse(t.db, unnamed(org), id, { key });
    const again = await copyCourse(t.db, unnamed(org), id, { key, forNewPeople: true });
    expect(plain).toMatchObject({ isNew: true, course: { category: 'Safety' } });
    expect(again).toMatchObject({ isNew: true, course: { category: null } });
    expect(await copyCourse(t.db, unnamed(org), id, { key, forNewPeople: true })).toMatchObject({
      isNew: false,
      course: { category: null },
    });
    expect(await stored.course(t.db, id)).toMatchObject({ category: 'Safety' });
  });

  it('has none of its learners', async () => {
    const { courseId } = await seedEnrolment(t.db, org);
    const copy = await copied(courseId);
    expect(await t.db.$count(enrolments, eq(enrolments.courseId, copy.id))).toBe(0);
    expect(await deleteCourse(t.db, unnamed(org), copy.id)).toBe('deleted');
  });

  it('is on record as made from the other one', async () => {
    const id = await seedCourse(t.db, org);
    const copy = await copied(id);
    const records = await t.db
      .select({ action: auditEvents.action, details: auditEvents.details })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, copy.id));
    expect(records).toEqual([{ action: 'course.created', details: { copiedFrom: id } }]);
  });

  it('is not made of a course of another company', async () => {
    const id = await seedCourse(t.db, other);
    const before = await t.db.$count(courses);
    expect(await copyCourse(t.db, unnamed(org), id)).toBeUndefined();
    expect(await t.db.$count(courses)).toBe(before);
  });
});

describe('its modules and lessons', () => {
  const linesOf = async (courseId: string) => {
    const items = await storedModules.itemsOf(t.db, courseId);
    return (await storedModules.modulesOf(t.db, courseId)).map(({ id, title }) => [
      title,
      ...items.filter(({ moduleId }) => moduleId === id).map((item) => item.title),
    ]);
  };

  it('are its own, in the same order, without what was taken out', async () => {
    const { courseId, module } = await divided();
    const next = await seedModule(t.db, { organisationId: org, courseId }, 1, 'Later');
    await seedItem(t.db, next, 1, COACH_ITEM);
    await seedItem(t.db, next, 0, VIDEO_ITEM);
    await seedItem(t.db, module, 0, { title: 'Guide', activity: 'video', openIn: 'frame' });
    const gone = { moduleId: null, removedAt: new Date(), title: 'Gone' };
    await seedItem(t.db, module, 1, gone);

    const copy = await copied(courseId);
    expect(copy.hasModules).toBe(true);
    expect(await linesOf(copy.id)).toEqual([
      ['Module 1', 'Guide'],
      ['Later', VIDEO_ITEM.title, COACH_ITEM.title],
    ]);
    const mine = await storedModules.itemsOf(t.db, copy.id);
    expect(mine.find(({ title }) => title === 'Guide')).toMatchObject({
      activity: 'video',
      openIn: 'frame',
    });
    const theirs = new Set((await storedModules.itemsOf(t.db, courseId)).map(({ id }) => id));
    expect(mine.some(({ id }) => theirs.has(id))).toBe(false);
  });

  it('keep saying what they were taken from the library as', async () => {
    const [{ id: libraryItemId }] = await t.db
      .insert(libraryItems)
      .values({ organisationId: org, title: 'Guide', ...LINK_CONTENT })
      .returning();
    const { courseId, module } = await divided();
    await seedItem(t.db, module, 0, { ...LINK_CONTENT, libraryItemId });
    const copy = await copied(courseId);
    expect(await storedModules.itemsOf(t.db, copy.id)).toMatchObject([{ libraryItemId }]);
  });

  it('have pages that can be changed without changing the first course', async () => {
    const { courseId, module } = await divided();
    const { pageId, pictureId } = await seedPage(t.db, org, 'First words');
    const doc = sampleBook([pictureId]);
    expect(
      await savePage(t.db, org, { id: pageId, revision: 1 }, { doc, pictureIds: [pictureId] }),
    ).toMatchObject({ status: 'saved' });
    await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
    const copy = await copied(courseId);
    const [{ pageId: copiedId }] = await storedModules.itemsOf(t.db, copy.id);
    expect(copiedId).not.toBe(pageId);
    const read = async (id: string) =>
      (await t.db.select().from(lessonPages).where(eq(lessonPages.id, id)))[0];
    const before = await read(pageId);
    expect(await read(copiedId ?? '')).toMatchObject({
      doc: before.doc,
      pictureIds: [pictureId],
      revision: 1,
    });
    expect(
      (
        await savePage(
          t.db,
          org,
          { id: copiedId ?? '', revision: 1 },
          { doc: { type: 'doc', content: [] }, pictureIds: [] },
        )
      ).status,
    ).toBe('book');
    await savePage(
      t.db,
      org,
      { id: copiedId ?? '', revision: 1 },
      {
        doc: sampleBook(),
        pictureIds: [],
      },
    );
    expect((await read(copiedId ?? '')).revision).toBe(2);
    expect(await read(pageId)).toEqual(before);
  });

  it('have a page each, also where two lessons of the first course share one', async () => {
    const { courseId, module } = await divided();
    const { pageId } = await seedPage(t.db, org);
    for (const position of [0, 1]) {
      await seedItem(t.db, module, position, { ...PAGE_ITEM, pageId });
    }
    const before = await t.db.$count(lessonPages);
    const copy = await copied(courseId);
    const named = (await storedModules.itemsOf(t.db, copy.id)).map((item) => item.pageId);
    expect(new Set([pageId, ...named]).size).toBe(3);
    expect(await t.db.$count(lessonPages)).toBe(before + 2);
  });

  it('are all there for a course that holds as much as a course can', async () => {
    const { courseId, module } = await divided({ title: 'x'.repeat(200) });
    const modules: SeededModule[] = [module];
    for (let at = 1; at < MAX_COURSE_MODULES; at += 1) {
      modules.push(await seedModule(t.db, { organisationId: org, courseId }, at));
    }
    for (let at = 0; at < MAX_COURSE_ITEMS; at += 1) {
      const place = Math.floor(at / MAX_COURSE_MODULES);
      await seedItem(t.db, modules[at % MAX_COURSE_MODULES], place, { title: `Lesson ${at}` });
    }
    const copy = await copied(courseId);
    expect(copy.title).toHaveLength(200);
    expect(await linesOf(copy.id)).toEqual(await linesOf(courseId));
    expect((await storedModules.itemsOf(t.db, copy.id)).length).toBe(MAX_COURSE_ITEMS);
  });
});

describe('its uploaded picture', () => {
  const pictureOf = (courseId: string, version: string | null) =>
    t.db.$count(
      coursePictures,
      and(eq(coursePictures.courseId, courseId), eq(coursePictures.version, version ?? '')),
    );

  it('stays when the first course is deleted', async () => {
    const id = await seedCourse(t.db, org);
    await saveCoursePicture(t.db, unnamed(org), id, picture(20));
    const copy = await copied(id);
    await deleteCourse(t.db, unnamed(org), id);
    expect(await pictureOf(copy.id, copy.coverVersion)).toBe(1);
  });

  it('is refused where the company has no room for it, and nothing is left behind', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const company = await seedOrganisation(t.db);
    const id = await seedCourse(t.db, company);
    await saveCoursePicture(t.db, unnamed(company), id, picture(MiB / 2 + 1));
    await expect(copyCourse(t.db, unnamed(company), id)).rejects.toMatchObject({
      kind: 'storage',
    });
    expect(await t.db.$count(courses, eq(courses.organisationId, company))).toBe(1);
  });
});
