import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { storedModules } from '../../../__tests__/module-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { companyStorageBytes } from '../../../company-storage.js';
import * as schema from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { packageLeftoversOf } from '../../package-leftovers.js';
import { type CourseFromFile } from '../new-course.js';
import { expectFiles } from '../new-files.js';
import { fromFileId } from '../once.js';
import { addCourseFromFile } from '../write.js';
import { bareCourse, playing, scormRow, videoFile, wholeCourse } from './new-course.js';

const { auditEvents, coursePictures, courses, lessonPages, lessonPictures } = schema;
const { organisations, packageLeftovers, scormPackageFiles, scormPackages } = schema;
const { videoCaptions, videos } = schema;
const MiB = 1024 ** 2;
const KEY = crypto.randomUUID();

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

const place = () => `scorm/${org}/${randomUUID()}/${randomUUID()}/`;
const add = (made: CourseFromFile) => addCourseFromFile(t.db, unnamed(org), made);
const noted = () => t.db.$count(packageLeftovers, eq(packageLeftovers.organisationId, org));
const usedBytes = async () => {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
};
async function expectNothingMade() {
  const tables = [courses, coursePictures, lessonPages, lessonPictures, scormPackages, videos];
  for (const table of [...tables, auditEvents]) {
    expect(await t.db.$count(table, eq(table.organisationId, org))).toBe(0);
  }
}

describe('a course from a file', () => {
  it('is a draft with its modules, lessons, page, pictures and package', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = wholeCourse(files);
    const result = await add(made);
    expect(result).toMatchObject({
      status: 'made',
      course: { id: made.id, published: false, hasModules: true, coverVersion: made.cover?.id },
    });
    const [book] = await t.db
      .select()
      .from(lessonPages)
      .where(eq(lessonPages.id, made.pages[0].id));
    expect(book).toMatchObject(await made.pages[0].read());
    const modules = await storedModules.modulesOf(t.db, made.id);
    expect(modules.map(({ title }) => title)).toEqual(['First steps', 'Nothing yet']);
    const items = await storedModules.itemsOf(t.db, made.id);
    expect(items).toMatchObject([
      { title: 'Read this', kind: 'page', pageId: made.pages[0].id, position: 0 },
      { title: 'Play this', kind: 'scorm', position: 1 },
    ]);
    const packages = await t.db
      .select()
      .from(scormPackages)
      .where(eq(scormPackages.courseId, made.id));
    expect(packages).toMatchObject([
      { itemId: items[1].id, version: 1, fileCount: 1, warnings: ['One thing'] },
    ]);
    const listed = eq(scormPackageFiles.packageId, packages[0].id);
    expect(await t.db.$count(scormPackageFiles, listed)).toBe(1);
    // Ten of the package, four of each picture. Its files belong to a course now.
    expect(await usedBytes()).toBe(18);
    expect(await noted()).toBe(0);
  });

  it('is on record as made, with how much it was', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = wholeCourse(files);
    // It is in the file as well, whether somebody has to take it or not.
    made.modules![0]!.items[1]!.optional = true;
    await add(made);
    const records = await t.db
      .select({ action: auditEvents.action, details: auditEvents.details })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, made.id));
    expect(records).toEqual([
      { action: 'course.created', details: { modules: '2', lessons: '2' } },
    ]);
  });

  it('keeps a hidden module and a hidden lesson hidden', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = wholeCourse(files);
    made.modules![0]!.items[1]!.hidden = true;
    made.modules![1]!.hidden = true;
    await add(made);
    const modules = await storedModules.modulesOf(t.db, made.id);
    const items = await storedModules.itemsOf(t.db, made.id);
    expect(modules.map(({ hidden }) => hidden)).toEqual([false, true]);
    expect(items.filter(({ hidden }) => hidden).map(({ id }) => id)).toEqual([
      made.modules![0]!.items[1]!.id,
    ]);
  });

  it('keeps the day a module and a lesson open', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = wholeCourse(files);
    const opensAt = new Date('2095-01-05T09:00:00Z');
    Object.assign(made.modules![0]!.items[1]!, { opensAt });
    Object.assign(made.modules![1]!, { opensAfterDays: 3 });
    await add(made);
    expect(await storedModules.modulesOf(t.db, made.id)).toMatchObject([
      { opensAt: null, opensAfterDays: null },
      { opensAt: null, opensAfterDays: 3 },
    ]);
    expect(await storedModules.itemsOf(t.db, made.id)).toMatchObject([
      { opensAt: null, opensAfterDays: null },
      { opensAt, opensAfterDays: null },
    ]);
  });

  it('plays its uploaded video, with captions', async () => {
    const file = videoFile(org);
    await expectFiles(t.db, org, [file.storageKey]);
    const made = bareCourse({ content: playing(file), videos: [file], bytes: 57 });
    const result = await add(made);
    expect(result).toMatchObject({
      course: {
        ...{ kind: 'video', videoId: file.id, contentUrl: null, durationSeconds: 7 },
        ...{ completionRule: 'watched_share', completionPercent: 80 },
      },
    });
    const [row] = await t.db.select().from(videos).where(eq(videos.id, file.id));
    expect(row).toMatchObject({ courseId: made.id, state: 'ready' });
    expect(await t.db.$count(videoCaptions, eq(videoCaptions.videoId, file.id))).toBe(1);
    expect(await usedBytes()).toBe(57);
  });

  it('has a video once that two lessons play, each with a share to watch of its own', async () => {
    const [shared, other] = [videoFile(org), videoFile(org)];
    await expectFiles(t.db, org, [shared.storageKey, other.storageKey]);
    const lesson = (file: typeof shared, percent: number) => ({
      ...{ id: randomUUID(), title: 'Watch this', description: null },
      content: playing(file, percent),
    });
    const items = [lesson(shared, 80), lesson(other, 90), lesson(shared, 60)];
    const modules = [{ title: 'Films', items }];
    const made = bareCourse({ modules, videos: [shared, other], bytes: 114 });
    expect(await add(made)).toMatchObject({
      status: 'made',
      course: { kind: null, videoId: null },
    });
    const lesson1 = { kind: 'video', contentUrl: null, durationSeconds: 7 };
    expect(await storedModules.itemsOf(t.db, made.id)).toMatchObject([
      { ...lesson1, videoId: shared.id, completionPercent: 80 },
      { ...lesson1, videoId: other.id, completionPercent: 90 },
      { ...lesson1, videoId: shared.id, completionPercent: 60 },
    ]);
    const rows = await t.db.select().from(videos).where(eq(videos.organisationId, org));
    expect(rows.map(({ courseId, state }) => [courseId, state])).toEqual([
      [made.id, 'ready'],
      [made.id, 'ready'],
    ]);
    expect(await usedBytes()).toBe(114);
    expect(await noted()).toBe(0);
  });

  it('is made once under one id: again it is the same, however it was changed since', async () => {
    const id = fromFileId(unnamed(org), KEY);
    await add(bareCourse({ id }));
    await t.db.update(courses).set({ title: 'Ours now' }).where(eq(courses.id, id));
    const files = place();
    await expectFiles(t.db, org, [files]);
    expect(await add({ ...wholeCourse(files), id })).toMatchObject({
      status: 'made_before',
      course: { id, title: 'Ours now' },
    });
    expect(await t.db.$count(auditEvents, eq(auditEvents.targetId, id))).toBe(1);
    // The files of the second try are still to be taken away.
    expect(await noted()).toBe(1);
    await deleteCourse(t.db, unnamed(org), id);
    expect(await add(bareCourse({ id }))).toEqual({ status: 'deleted' });
  });

  it('has another id for another person, company and key', () => {
    const [one, two] = [randomUUID(), randomUUID()];
    const actor = (organisationId: string, id: string) => ({ organisationId, id, requestId: null });
    const ids = [
      fromFileId(actor(org, one), KEY),
      fromFileId(actor(org, two), KEY),
      fromFileId(actor(randomUUID(), one), KEY),
      fromFileId(actor(org, one), randomUUID()),
    ];
    expect(new Set(ids).size).toBe(4);
    expect(fromFileId(actor(org, one), KEY)).toBe(ids[0]);
  });

  it('can be empty', async () => {
    expect(await add(bareCourse())).toMatchObject({ status: 'made', course: { kind: null } });
  });
});

describe('nothing is made', () => {
  const later = (hours: number) =>
    t.db
      .update(packageLeftovers)
      .set({ removedAt: sql`now() - ${hours} * interval '1 hour'` })
      .where(eq(packageLeftovers.organisationId, org));

  it('when storing the files took so long that they may be swept away', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    await later(1);
    expect(await add(wholeCourse(files))).toEqual({ status: 'files_gone' });
    await expectNothingMade();
    expect(await noted()).toBe(1);
  });

  it('when they were swept away', async () => {
    const files = [place(), place()];
    await expectFiles(t.db, org, [files[0]]);
    const made = bareCourse({ packages: files.map((prefix) => scormRow(prefix)) });
    expect(await add(made)).toEqual({ status: 'files_gone' });
    await expectNothingMade();
    expect(await noted()).toBe(1);
  });

  it('when the company has no room', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = { ...wholeCourse(files), bytes: MiB + 1 };
    await expect(add(made)).rejects.toMatchObject({ kind: 'storage' });
    await expectNothingMade();
    expect(await noted()).toBe(1);
  });

  it('when one of its pages cannot be read again', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    const made = wholeCourse(files);
    made.pages[0].read = () => Promise.reject(new Error('unreadable'));
    await expect(add(made)).rejects.toThrow('unreadable');
    await expectNothingMade();
  });
});

describe('files that are being stored', () => {
  const swept = async () =>
    (await packageLeftoversOf(t.db)).filter(({ organisationId }) => organisationId === org);
  const now = () =>
    t.db
      .update(packageLeftovers)
      .set({ removedAt: sql`now()` })
      .where(eq(packageLeftovers.organisationId, org));

  it('are left alone by the sweep until their time is over', async () => {
    const files = place();
    await expectFiles(t.db, org, [files]);
    expect(await swept()).toEqual([]);
    await now();
    expect(await swept()).toEqual([{ organisationId: org, storagePrefix: files }]);
  });

  it('are left alone for good when a video plays them', async () => {
    const file = videoFile(org);
    await expectFiles(t.db, org, [file.storageKey]);
    await add(bareCourse({ content: playing(file), videos: [file], bytes: 57 }));
    await expectFiles(t.db, org, [file.storageKey]);
    await now();
    expect(await swept()).toEqual([]);
  });
});
