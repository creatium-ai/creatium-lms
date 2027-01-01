import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveAiCoachPicture } from '../ai-coach.js';
import { findBrandPicture, removeBrandPicture, saveBrandPicture } from '../brand.js';
import { saveCoursePicture } from '../courses/cover.js';
import { setPicture } from '../badges/picture.js';
import { companyStorageBytes } from '../company-storage.js';
import { addScormPackage } from '../courses/scorm/packages.js';
import { deleteCourse } from '../courses/delete.js';
import { deleteCourseForGood } from '../courses/delete-for-good.js';
import { deleteXapiDocument, saveXapiDocument } from '../courses/cmi5/documents.js';
import { organisations } from '../schema.js';
import { attachVideo } from '../videos/attach.js';
import { claimCompletion, endVideoUpload, startVideoUpload } from '../videos/uploads.js';
import { launchCmi5, seedCmi5Package, textDocument } from './cmi5-seeds.js';
import { seedBadge } from './badge-seeds.js';
import { seedCourse, seedEnrolment, stored, unnamed } from './course-seeds.js';
import { newPackage, seedScormPackage } from './scorm-seeds.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';
import { expire, MiB, PART, seedVideo } from './video-seeds.js';

let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
  vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

const picture = (size: number) => ({
  bytes: Buffer.alloc(size),
  contentType: 'image/png' as const,
});
const tooMuch = { kind: 'storage' };
const start = async (id: string, byteSize: number) => {
  const courseId = await seedCourse(t.db, id);
  return startVideoUpload(
    t.db,
    unnamed(id),
    { courseId, fileName: 'lesson.mp4', byteSize },
    { maxBytes: 5 * MiB, partSize: PART, openPerCourse: 3, openPerOrganisation: 10 },
  );
};

/** Until then its files are kept, and count. */
async function gone(...[db, actor, id]: Parameters<typeof deleteCourse>) {
  expect(await deleteCourse(db, actor, id)).toBe('deleted');
  const deletion = await stored.deletion(t.db, id);
  expect(await deleteCourseForGood(db, actor, id, deletion)).toBe('deleted');
}

describe('all files of one company', () => {
  it('counts the pictures of badges, and one that is replaced only once', async () => {
    const used = () =>
      t.db
        .select({ bytes: companyStorageBytes })
        .from(organisations)
        .where(eq(organisations.id, org));
    const badgeId = await seedBadge(t.db, org, { picture: Buffer.alloc(100) });
    await seedBadge(t.db, other, { picture: Buffer.alloc(50) });
    expect(await used()).toEqual([{ bytes: 100 }]);
    const set = (size: number) =>
      t.db.transaction((tx) => setPicture(tx, { organisationId: org, badgeId }, picture(size)));
    const course = await seedCourse(t.db, org);
    await seedScormPackage(t.db, org, course, { totalBytes: MiB - 100 });
    await expect(set(101)).rejects.toMatchObject(tooMuch);
    await set(100);
    expect(await used()).toEqual([{ bytes: MiB }]);
  });

  it('adds every retained version, logos, backgrounds and coach pictures, with credit for a replacement or removal', async () => {
    const actor = unnamed(org);
    const course = await seedCourse(t.db, org);
    await seedScormPackage(t.db, org, course, { totalBytes: MiB - 100 });
    await seedScormPackage(t.db, org, course, { totalBytes: 10 });
    const cmi5 = await seedCourse(t.db, org);
    await seedCmi5Package(t.db, org, cmi5, { totalBytes: 20 });
    await saveBrandPicture(t.db, actor, 'logo', picture(30));
    await saveBrandPicture(t.db, actor, 'background', picture(20));
    await saveAiCoachPicture(t.db, actor, picture(20));
    await expect(saveBrandPicture(t.db, actor, 'logo', picture(31))).rejects.toMatchObject(tooMuch);
    expect((await findBrandPicture(t.db, org, 'logo'))?.bytes.length).toBe(30);
    await saveBrandPicture(t.db, actor, 'logo', picture(10));
    await saveAiCoachPicture(t.db, actor, picture(40));
    await expect(seedCmi5Package(t.db, org, cmi5)).rejects.toMatchObject(tooMuch);
    await expect(addScormPackage(t.db, actor, newPackage(course))).rejects.toMatchObject(tooMuch);
    await seedCmi5Package(t.db, other, await seedCourse(t.db, other), { totalBytes: MiB });
    await removeBrandPicture(t.db, actor, 'background');
    await seedScormPackage(t.db, org, course, { totalBytes: 20 });
    await gone(t.db, actor, cmi5);
    await saveBrandPicture(t.db, actor, 'background', picture(20));
    await expect(start(org, 1)).rejects.toMatchObject(tooMuch);
    await saveAiCoachPicture(t.db, actor, null);
    expect((await start(org, 40)).status).toBe('started');
  });

  it('counts files that several packages play from once, until the last package is gone', async () => {
    const usedBytes = async () => {
      const [{ bytes }] = await t.db
        .select({ bytes: companyStorageBytes })
        .from(organisations)
        .where(eq(organisations.id, org));
      return bytes;
    };
    const one = await seedCourse(t.db, org);
    const two = await seedCourse(t.db, org);
    const shared = { totalBytes: 600, storagePrefix: 'scorm/shared/' };
    await seedScormPackage(t.db, org, one, shared);
    await seedScormPackage(t.db, org, two, shared);
    await seedScormPackage(t.db, org, two, { totalBytes: 600 });
    expect(await usedBytes()).toBe(1200);
    await gone(t.db, unnamed(org), one);
    expect(await usedBytes()).toBe(1200);
    await gone(t.db, unnamed(org), two);
    expect(await usedBytes()).toBe(0);
  });

  it('counts the pictures of courses, with credit for the one that is replaced', async () => {
    const actor = unnamed(org);
    const course = await seedCourse(t.db, org);
    const another = await seedCourse(t.db, org);
    await seedScormPackage(t.db, org, course, { totalBytes: MiB - 50 });
    await saveCoursePicture(t.db, actor, course, picture(30));
    await saveCoursePicture(t.db, actor, another, picture(20));
    await expect(saveCoursePicture(t.db, actor, course, picture(31))).rejects.toMatchObject(
      tooMuch,
    );
    await saveCoursePicture(t.db, actor, course, picture(29));
    await gone(t.db, actor, another);
    await saveCoursePicture(t.db, actor, course, picture(50));
  });

  it('reserves a video once, releases a cancellation, expiry or course deletion and keeps the other company independent', async () => {
    const actor = unnamed(org);
    const result = await start(org, MiB);
    if (result.status !== 'started') {
      throw new Error(result.status);
    }
    await expect(start(org, 1)).rejects.toMatchObject(tooMuch);
    expect((await start(other, MiB)).status).toBe('started');
    await endVideoUpload(t.db, actor, result.video.id, { cancelled: true });
    const expired = await seedVideo(t.db, org, await seedCourse(t.db, org));
    await expire(t.db, expired.id);
    const next = await start(org, MiB);
    if (next.status !== 'started') {
      throw new Error(next.status);
    }
    const { id, courseId } = next.video;
    await claimCompletion(t.db, org, id);
    const resultOf = await attachVideo(t.db, actor, id, {
      durationSeconds: 20,
      codecs: 'avc1',
      contentType: 'video/mp4',
    });
    expect(resultOf.status).toBe('attached');
    await expect(start(org, 1)).rejects.toMatchObject(tooMuch);
    await gone(t.db, actor, courseId!);
    expect((await start(org, MiB)).status).toBe('started');
  });

  it('keeps existing files when a limit is introduced and rechecks uploads already in flight', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', undefined);
    const pending = await start(org, MiB + 1);
    if (pending.status !== 'started') {
      throw new Error(pending.status);
    }
    await saveBrandPicture(t.db, unnamed(org), 'logo', picture(8));
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    await claimCompletion(t.db, org, pending.video.id);
    const probed = { durationSeconds: 20, codecs: 'avc1', contentType: 'video/mp4' } as const;
    await expect(attachVideo(t.db, unnamed(org), pending.video.id, probed)).rejects.toMatchObject(
      tooMuch,
    );
    await expect(saveAiCoachPicture(t.db, unnamed(org), picture(1))).rejects.toMatchObject(tooMuch);
    expect((await findBrandPicture(t.db, org, 'logo'))?.bytes.length).toBe(8);
    await saveBrandPicture(t.db, unnamed(org), 'logo', picture(7));
    await saveAiCoachPicture(t.db, unnamed(other), picture(1));
  });

  it('charges uploaded State and Profile bytes, leaving read-only launch metadata and other companies alone', async () => {
    const enrolment = await seedEnrolment(t.db, org);
    await seedCmi5Package(t.db, org, enrolment.courseId, { totalBytes: MiB - 5 });
    const { registrationId } = await launchCmi5(t.db, enrolment);
    const state = { userId: enrolment.userId, registrationId };
    const profile = { userId: enrolment.userId, registrationId: null };
    const save = (owner: typeof state | typeof profile, value: string) =>
      t.db.transaction((tx) => saveXapiDocument(tx, owner, 'page', textDocument(value)));
    await save(state, 'one');
    await save(profile, 'ab');
    await expect(save(profile, 'abc')).rejects.toMatchObject(tooMuch);
    await save({ userId: await seedPerson(t.db, other), registrationId: null }, 'abc');
    await t.db.transaction((tx) => deleteXapiDocument(tx, state, 'page'));
    await save(profile, 'abcde');
    const usage = (id: string) =>
      t.db
        .select({ bytes: companyStorageBytes })
        .from(organisations)
        .where(eq(organisations.id, id));
    expect(await usage(org)).toEqual([{ bytes: MiB }]);
    expect(await usage(other)).toEqual([{ bytes: 3 }]);
  });
});
