import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../../__tests__/page-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { seedCaptions, seedCourseFile } from '../../../__tests__/video-seeds.js';
import { auditEvents, scormPackages } from '../../../schema.js';
import { saveCoursePicture } from '../../cover.js';
import { captionsIn } from '../captions.js';
import { type CourseLimits, readCourseContents } from '../read.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, published: false };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const NO_LIMITS: CourseLimits = { take: () => undefined, check: () => undefined };
const read = (courseId: string, limits: Partial<CourseLimits> = {}) =>
  readCourseContents(t.db, unnamed(org), courseId, { ...NO_LIMITS, ...limits });
const recordsOf = (courseId: string) =>
  t.db
    .select({ action: auditEvents.action, details: auditEvents.details })
    .from(auditEvents)
    .where(eq(auditEvents.targetId, courseId));

describe('what goes in the file of a course', () => {
  it('is its modules and lessons in order, without what was taken out', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const first = await seedModule(t.db, { organisationId: org, courseId });
    const last = await seedModule(t.db, { organisationId: org, courseId }, 1, 'Later');
    await seedItem(t.db, last, 1, { title: 'Second' });
    await seedItem(t.db, last, 0, { title: 'First' });
    await seedItem(t.db, first, 0, { moduleId: null, removedAt: new Date(), title: 'Gone' });

    const contents = await read(courseId);
    expect(contents?.modules.map(({ title }) => title)).toEqual(['Module 1', 'Later']);
    const inOrder = contents?.items.filter(({ moduleId }) => moduleId === last.id);
    expect(inOrder?.map(({ title }) => title)).toEqual(['First', 'Second']);
    expect(contents?.items).toHaveLength(2);
    expect(contents?.written).toEqual({ pages: 0, pictures: 0, bytes: 0 });
  });

  it('has the lessons module by module, also where they have the same place', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const at = { organisationId: org, courseId };
    const [first, last] = [await seedModule(t.db, at), await seedModule(t.db, at, 1, 'Later')];
    for (const place of [0, 1]) {
      await seedItem(t.db, last, place, { title: `Later ${place}` });
      await seedItem(t.db, first, place, { title: `First ${place}` });
    }
    const titles = (await read(courseId))?.items.map(({ title }) => title);
    expect(titles).toEqual(['First 0', 'First 1', 'Later 0', 'Later 1']);
  });

  it('counts the pages and their pictures, and the picture of the course', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const module = await seedModule(t.db, { organisationId: org, courseId });
    const { pageId } = await seedPage(t.db, org);
    await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
    const picture = { contentType: 'image/webp', bytes: Buffer.alloc(1000, 1) } as const;
    await saveCoursePicture(t.db, unnamed(org), courseId, picture);

    const written = (await read(courseId))?.written;
    expect(written).toMatchObject({ pages: 1, pictures: 2 });
    expect(written?.bytes).toBeGreaterThan(1001);
  });

  it('has an upload once, however many lessons play from it, and only its newest version', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const module = await seedModule(t.db, { organisationId: org, courseId });
    const [one, two] = [
      await seedItem(t.db, module, 0, SCORM_ITEM),
      await seedItem(t.db, module, 1, SCORM_ITEM),
    ];
    const upload = `scorm/${courseId}/shared/`;
    await seedScormPackage(t.db, org, courseId, { target: { itemId: one } });
    const shared = { storagePrefix: upload, launchHref: 'one.html' };
    await seedScormPackage(t.db, org, courseId, { ...shared, target: { itemId: one } });
    await seedScormPackage(t.db, org, courseId, {
      ...{ ...shared, launchHref: 'two.html' },
      target: { itemId: two },
    });

    const contents = await read(courseId);
    const about = { title: expect.any(String), settings: expect.any(Object) };
    expect(contents?.played).toEqual([
      { ...about, itemId: one, storagePrefix: upload, launchHref: 'one.html' },
      { ...about, itemId: two, storagePrefix: upload, launchHref: 'two.html' },
    ]);
    expect(contents?.uploads).toEqual([
      { kind: 'scorm', storagePrefix: upload, files: [{ path: 'Index.html', size: 10 }] },
    ]);
    expect(await t.db.$count(scormPackages, eq(scormPackages.courseId, courseId))).toBe(3);
  });

  it('has the package of a course that was never divided', async () => {
    const courseId = await seedCourse(t.db, org);
    const { storagePrefix } = await seedCmi5Package(t.db, org, courseId);
    const contents = await read(courseId);
    expect(contents?.played).toEqual([
      {
        ...{ itemId: null, storagePrefix, title: expect.any(String), launchHref: null },
        settings: null,
      },
    ]);
    expect(contents?.uploads).toMatchObject([{ kind: 'cmi5', storagePrefix }]);
  });

  it('has its uploaded video, with the captions of each language', async () => {
    const courseId = await seedCourse(t.db, org);
    const { id, storageKey, byteSize } = await seedCourseFile(t.db, org, courseId);
    const german = await seedCaptions(t.db, org, id, 'de');
    await seedCaptions(t.db, org, id, 'en');
    expect((await read(courseId))?.videos).toEqual([
      {
        ...{ id, storageKey, byteSize, contentType: 'video/mp4', fileName: 'lesson.mp4' },
        captions: [
          { language: 'de', bytes: Buffer.byteLength(german) },
          { language: 'en', bytes: Buffer.byteLength(german) },
        ],
      },
    ]);
    const video = { organisationId: org, videoId: id };
    expect(await captionsIn(t.db, video, 'de')).toBe(german);
    expect(await captionsIn(t.db, video, 'fr')).toBeUndefined();
    const elsewhere = { ...video, organisationId: await seedOrganisation(t.db) };
    expect(await captionsIn(t.db, elsewhere, 'de')).toBeUndefined();
  });
});

describe('taking a course along', () => {
  it('is on record, with how much it was', async () => {
    const courseId = await seedCourse(t.db, org);
    await read(courseId);
    const details = { modules: '0', lessons: '1' };
    expect(await recordsOf(courseId)).toEqual([{ action: 'course.exported', details }]);
  });

  it('is not on record when it was refused', async () => {
    const courseId = await seedCourse(t.db, org);
    const refuse = () => {
      throw new Error('too large');
    };
    await expect(read(courseId, { check: refuse })).rejects.toThrow('too large');
    expect(await recordsOf(courseId)).toEqual([]);
  });

  it('reads no package after the one that is refused', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const module = await seedModule(t.db, { organisationId: org, courseId });
    for (const place of [0, 1, 2]) {
      const itemId = await seedItem(t.db, module, place, SCORM_ITEM);
      await seedScormPackage(t.db, org, courseId, { target: { itemId } });
    }
    const take = vi.fn(() => {
      if (take.mock.calls.length === 2) {
        throw new Error('too large');
      }
    });
    await expect(read(courseId, { take })).rejects.toThrow('too large');
    expect(take).toHaveBeenCalledTimes(2);
    const actions = (await recordsOf(courseId)).map(({ action }) => action);
    expect(actions).not.toContain('course.exported');
  });

  it('finds no course of another company', async () => {
    const theirs = await seedCourse(t.db, await seedOrganisation(t.db));
    expect(await read(theirs)).toBeUndefined();
    expect(await recordsOf(theirs)).toEqual([]);
  });
});
