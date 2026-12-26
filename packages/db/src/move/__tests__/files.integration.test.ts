import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import * as schema from '../../schema.js';
import { findMovedFile, readMovedFiles, sizeOfMovedFiles } from '../files.js';
import { seedCompany } from './copy.js';

const { cmi5PackageFiles, lessonFiles, scormPackageFiles, scormPackages, videos } = schema;

let t: OpenTestDb;
let oak: string;
let pine: string;

beforeAll(async () => {
  t = await openTestDb();
  oak = await seedCompany(t.db);
  pine = await seedCompany(t.db);
});
afterAll(() => t.close());

const packageOf = async (organisationId: string) => {
  const [found] = await t.db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.organisationId, organisationId));
  return found;
};

describe('the files of one company', () => {
  it('lists its videos, lesson files and the files of its packages, and none of the company next to it', async () => {
    const { files, next } = await readMovedFiles(t.db, oak);
    expect(next).toBeNull();
    expect(new Set(files.map(({ of }) => of))).toEqual(new Set(['video', 'scorm', 'cmi5', 'file']));
    const theirs = (await readMovedFiles(t.db, pine)).files;
    expect(theirs).toHaveLength(files.length);
    const all = [...files, ...theirs];
    expect(new Set(all.map(({ of, id, path }) => [of, id, path].join())).size).toBe(all.length);
    const rows =
      (await t.db.$count(scormPackageFiles)) +
      (await t.db.$count(cmi5PackageFiles)) +
      (await t.db.$count(videos, eq(videos.state, 'ready'))) +
      (await t.db.$count(lessonFiles, eq(lessonFiles.state, 'ready')));
    expect(all).toHaveLength(rows);
  });

  it('says where a file is, how large it is and of what type', async () => {
    const { id, storagePrefix } = await packageOf(oak);
    const [file] = await t.db
      .select()
      .from(scormPackageFiles)
      .where(eq(scormPackageFiles.packageId, id));
    const found = await findMovedFile(t.db, oak, { of: 'scorm', id, path: file.pathKey });
    expect(found).toEqual({
      of: 'scorm',
      id,
      path: file.pathKey,
      key: `${storagePrefix}${file.path}`,
      size: file.size,
      contentType: file.contentType,
    });
  });

  it('finds no file of another company, and none that is not there', async () => {
    for (const { of, id, path } of (await readMovedFiles(t.db, pine)).files) {
      expect(await findMovedFile(t.db, pine, { of, id, path })).toBeDefined();
      expect(await findMovedFile(t.db, oak, { of, id, path })).toBeUndefined();
    }
    const { id } = await packageOf(oak);
    expect(await findMovedFile(t.db, oak, { of: 'scorm', id, path: '../x' })).toBeUndefined();
    expect(await findMovedFile(t.db, oak, { of: 'video', id, path: '' })).toBeUndefined();
  });

  it('leaves out a video that is still being uploaded', async () => {
    const org = await seedOrganisation(t.db);
    const { id } = await seedVideo(t.db, org, await seedCourse(t.db, org));
    expect((await readMovedFiles(t.db, org)).files).toEqual([]);
    expect(await findMovedFile(t.db, org, { of: 'video', id, path: '' })).toBeUndefined();
    expect(await sizeOfMovedFiles(t.db, org)).toEqual({ files: 0, bytes: 0 });
  });

  it('leaves out a lesson file that is still being uploaded', async () => {
    const org = await seedOrganisation(t.db);
    const waiting = { state: 'storing', contentType: null, readyAt: null } as const;
    const id = await seedLessonFile(t.db, org, waiting);
    expect((await readMovedFiles(t.db, org)).files).toEqual([]);
    expect(await findMovedFile(t.db, org, { of: 'file', id, path: '' })).toBeUndefined();
  });

  it('lists the files that several packages play from once', async () => {
    const org = await seedOrganisation(t.db);
    const shared = { storagePrefix: `scorm/${org}/shared/` };
    for (let lesson = 0; lesson < 3; lesson += 1) {
      await seedScormPackage(t.db, org, await seedCourse(t.db, org), shared);
    }
    const { files } = await readMovedFiles(t.db, org);
    expect(files.map(({ key }) => key)).toEqual([`${shared.storagePrefix}Index.html`]);
    expect(await findMovedFile(t.db, org, files[0])).toEqual(files[0]);
    expect(await sizeOfMovedFiles(t.db, org)).toEqual({ files: 1, bytes: 10 });
  });

  it('gives every file once, page by page, and adds up their sizes', async () => {
    const { id: packageId } = await packageOf(oak);
    const before = (await readMovedFiles(t.db, oak)).files;
    await t.db.insert(scormPackageFiles).values(
      Array.from({ length: 600 }, (_, i) => ({
        packageId,
        pathKey: `more/${i}.html`,
        path: `More/${i}.html`,
        size: 5_000_000_000,
        contentType: 'text/html',
      })),
    );
    const first = await readMovedFiles(t.db, oak);
    const second = await readMovedFiles(t.db, oak, first.next);
    expect([first.files.length, second.next]).toEqual([500, null]);
    const files = [...first.files, ...second.files];
    expect(new Set(files.map(({ key }) => key)).size).toBe(before.length + 600);
    expect(files).toHaveLength(before.length + 600);
    const bytes = files.reduce((sum, { size }) => sum + size, 0);
    expect(await sizeOfMovedFiles(t.db, oak)).toEqual({ files: files.length, bytes });
  });
});
