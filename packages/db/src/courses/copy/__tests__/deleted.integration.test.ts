import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { SCORM_ITEM, seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { seedScormPackage } from '../../../__tests__/scorm-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { seedCourseFile } from '../../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../../company-storage.js';
import * as schema from '../../../schema.js';
import { claimVideoGarbage } from '../../../videos/index.js';
import { type CourseRow, NO_CONTENT } from '../../content-values.js';
import { deleteCourse } from '../../delete.js';
import { deleteOldCourses } from '../../delete-for-good.js';
import { packageLeftoversOf } from '../../package-leftovers.js';
import { restoreCourse } from '../../restore.js';
import { copyCourse } from '../index.js';

const { courses, organisations } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const actor = () => unnamed(org);
const copyOf = async (id: string) =>
  ((await copyCourse(t.db, actor(), id)) as { course: CourseRow }).course;
const remove = async (id: string) => expect(await deleteCourse(t.db, actor(), id)).toBe('deleted');
/** What the daily clean-up does once the 30 days are over. */
async function monthLater(id: string): Promise<void> {
  const deletedAt = sql`now() - interval '31 days'`;
  await t.db.update(courses).set({ deletedAt }).where(eq(courses.id, id));
  const failed: unknown[] = [];
  expect(await deleteOldCourses(t.db, (_course, error) => failed.push(error))).toBe(1);
  expect([failed, await stored.course(t.db, id)]).toEqual([[], undefined]);
}
async function usedBytes(): Promise<number> {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
}
/** The stored files that the sweeps would remove now. */
async function unwanted(): Promise<string[]> {
  const packages = await packageLeftoversOf(t.db, 1000);
  const videos = await claimVideoGarbage(t.db, 1000);
  return [
    ...packages.filter((one) => one.organisationId === org).map((one) => one.storagePrefix),
    ...videos.filter((one) => one.organisationId === org).map((one) => one.id),
  ];
}

describe('a deleted course', () => {
  it('cannot be copied, until it is restored', async () => {
    const id = await seedCourse(t.db, org);
    await remove(id);
    expect(await copyCourse(t.db, actor(), id)).toBeUndefined();
    expect(await t.db.$count(courses, eq(courses.organisationId, org))).toBe(1);

    await restoreCourse(t.db, actor(), id);
    expect(await copyOf(id)).toMatchObject({ deletedAt: null, deletedBy: null });
  });

  it('leaves its copies where they are', async () => {
    const id = await seedCourse(t.db, org);
    const copy = await copyOf(id);
    await remove(id);
    expect(await stored.course(t.db, copy.id)).toMatchObject({ deletedAt: null, deletedBy: null });
    await monthLater(id);
    expect(await stored.course(t.db, copy.id)).toEqual(copy);
  });
});

/** Puts one stored file in a new course. Answers what the sweeps know the file by. */
const FILES = {
  'an uploaded video': async () => {
    const id = await seedCourse(t.db, org);
    return { id, file: (await seedCourseFile(t.db, org, id)).id };
  },
  'a SCORM package': async () => {
    const id = await seedCourse(t.db, org);
    return { id, file: (await seedScormPackage(t.db, org, id)).storagePrefix };
  },
  'a cmi5 package': async () => {
    const id = await seedCourse(t.db, org);
    return { id, file: (await seedCmi5Package(t.db, org, id)).storagePrefix };
  },
  'the package of a lesson': async () => {
    const id = await seedCourse(t.db, org, { ...NO_CONTENT, hasModules: true });
    const module = await seedModule(t.db, { organisationId: org, courseId: id });
    const itemId = await seedItem(t.db, module, 0, SCORM_ITEM);
    const { storagePrefix } = await seedScormPackage(t.db, org, id, { target: { itemId } });
    return { id, file: storagePrefix };
  },
};

describe.each(Object.keys(FILES) as (keyof typeof FILES)[])('%s that a copy plays too', (kind) => {
  it.each(['original', 'copy'] as const)(
    'counts once and stays until both are gone for good, the %s first',
    async (first) => {
      const { id, file } = await FILES[kind]();
      const size = await usedBytes();
      expect(size).toBeGreaterThan(0);
      const copy = await copyOf(id);
      const [gone, kept] = first === 'original' ? [id, copy.id] : [copy.id, id];
      const now = async () => ({ bytes: await usedBytes(), unwanted: await unwanted() });
      const inUse = { bytes: size, unwanted: [] };
      expect(await now(), 'both are there').toEqual(inUse);

      await remove(gone);
      expect(await now(), 'one is deleted').toEqual(inUse);
      await monthLater(gone);
      expect(await now(), 'one is gone for good').toEqual(inUse);

      await remove(kept);
      expect(await now(), 'the other one can still come back').toEqual(inUse);
      await monthLater(kept);
      expect(await now(), 'both are gone').toEqual({ bytes: 0, unwanted: [file] });
    },
  );
});
