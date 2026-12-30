import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import {
  SCORM_ITEM,
  seedItem,
  seedModule,
  storedModules,
} from '../../../__tests__/module-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { seedCourseFile } from '../../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../../company-storage.js';
import * as schema from '../../../schema.js';
import { claimVideoGarbage, findAttachedCourse } from '../../../videos/index.js';
import { deleteCourse } from '../../delete.js';
import { deleteCourseForGood } from '../../delete-for-good.js';
import { packageLeftoversOf } from '../../package-leftovers.js';
import { copyCourse } from '../index.js';

const { cmi5PackageFiles, cmi5Packages, organisations, scormPackageFiles, scormPackages } = schema;
const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const copyOf = async (id: string) =>
  ((await copyCourse(t.db, unnamed(org), id)) as { course: { id: string } }).course;
async function remove(id: string) {
  await deleteCourse(t.db, unnamed(org), id);
  return deleteCourseForGood(t.db, unnamed(org), id, await stored.deletion(t.db, id));
}
const usedBytes = async () => {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
};
const leftovers = async () =>
  (await packageLeftoversOf(t.db)).filter(({ organisationId }) => organisationId === org);

describe('a course that plays a package', () => {
  it.each([
    ['SCORM', seedScormPackage, scormPackages, scormPackageFiles],
    ['cmi5', seedCmi5Package, cmi5Packages, cmi5PackageFiles],
  ] as const)('%s: its copy plays the same stored files', async (_name, seed, table, files) => {
    const id = await seedCourse(t.db, org);
    await seed(t.db, org, id, { storagePrefix: `old/${id}/`, title: 'Old' });
    const latest = await seed(t.db, org, id, { storagePrefix: `new/${id}/`, title: 'New' });

    const copy = await copyOf(id);
    const packages = await t.db.select().from(table).where(eq(table.courseId, copy.id));
    expect(packages).toMatchObject([
      { title: 'New', version: 1, itemId: null, storagePrefix: latest.storagePrefix },
    ]);
    expect(packages[0].id).not.toBe(latest.id);
    expect(await t.db.$count(files, eq(files.packageId, packages[0].id))).toBe(1);
    expect(await usedBytes()).toBe(20);
  });

  it('keeps the files until both courses are gone, whichever goes first', async () => {
    for (const first of ['original', 'copy'] as const) {
      const id = await seedCourse(t.db, org);
      const { storagePrefix } = await seedScormPackage(t.db, org, id);
      const copy = await copyOf(id);
      const [gone, kept] = first === 'original' ? [id, copy.id] : [copy.id, id];
      const before = (await leftovers()).length;
      expect(await remove(gone)).toBe('deleted');
      expect(await leftovers()).toHaveLength(before);
      const left = await t.db.select().from(scormPackages).where(eq(scormPackages.courseId, kept));
      expect(left).toMatchObject([{ storagePrefix }]);
      expect(await remove(kept)).toBe('deleted');
      expect((await leftovers()).at(-1)).toMatchObject({ storagePrefix });
    }
  });

  it('gives each lesson of the copy its own record', async () => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const module = await seedModule(t.db, { organisationId: org, courseId });
    const itemId = await seedItem(t.db, module, 0, SCORM_ITEM);
    const lessonOrder = { identifier: 'B', rule: { id: 'A' } };
    const { storagePrefix } = await seedScormPackage(t.db, org, courseId, {
      target: { itemId },
      lessonOrder,
    });
    const copy = await copyOf(courseId);
    const [item] = await storedModules.itemsOf(t.db, copy.id);
    const packages = await t.db
      .select()
      .from(scormPackages)
      .where(eq(scormPackages.courseId, copy.id));
    expect(packages).toMatchObject([{ itemId: item.id, storagePrefix, lessonOrder }]);
  });
});

describe('a course that plays an uploaded video', () => {
  it('shares the file, which stays for the copy and is counted once', async () => {
    const id = await seedCourse(t.db, org);
    const video = await seedCourseFile(t.db, org, id);
    const copy = await copyOf(id);
    expect(copy.videoId).toBe(video.id);
    expect(await usedBytes()).toBe(video.byteSize);
    expect(await findAttachedCourse(t.db, org, video.id)).toMatchObject({ id });

    expect(await remove(id)).toBe('deleted');
    expect(await usedBytes()).toBe(video.byteSize);
    expect(await claimVideoGarbage(t.db)).toEqual([]);
    expect(await stored.course(t.db, copy.id)).toMatchObject({ kind: 'video', videoId: video.id });

    expect(await remove(copy.id)).toBe('deleted');
    expect(await usedBytes()).toBe(0);
    expect(await claimVideoGarbage(t.db)).toMatchObject([{ id: video.id }]);
  });
});
