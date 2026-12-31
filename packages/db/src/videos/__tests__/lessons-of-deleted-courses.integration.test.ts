import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, stored, unnamed } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  fileItem,
  PART,
  READY,
  seedCaptions,
  seedCourseFile,
  seedVideo,
} from '../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../company-storage.js';
import { setPublished } from '../../courses/authoring.js';
import { copyCourse } from '../../courses/copy/index.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { enrol } from '../../courses/enrolments.js';
import { launchItem } from '../../courses/items/launch.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { type PackageTarget } from '../../courses/modules/packages.js';
import { restoreCourse } from '../../courses/restore.js';
import { listLibraryWithUploads } from '../../library/index.js';
import * as schema from '../../schema.js';
import { attachVideo } from '../attach.js';
import { findAttachedItem } from '../attached.js';
import { captionsFor, listCaptions, removeCaptions, saveCaptions } from '../captions.js';
import { grantPlayback, mediaFor } from '../playback.js';
import { previewFor } from '../preview.js';
import { claimVideoGarbage, forgetVideos } from '../sweep.js';
import { claimCompletion, startVideoUpload } from '../uploads.js';

const { courseItems, enrolments, organisations, videos } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 9, openPerOrganisation: 99 };
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** A course that is not published, with a lesson that plays this file, or one of its own. */
async function aLesson(file?: string) {
  const courseId = await seedCourse(t.db, org, EMPTY);
  const videoId = file ?? (await seedVideo(t.db, org, courseId, READY)).id;
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const itemId = await seedItem(t.db, module, 0, fileItem(videoId));
  return { courseId, videoId, moduleId: module.id, itemId };
}
type Lesson = Awaited<ReturnType<typeof aLesson>>;

const remove = async (courseId: string) =>
  expect(await deleteCourse(t.db, unnamed(org), courseId)).toBe('deleted');
const restore = async (courseId: string) =>
  expect(await restoreCourse(t.db, unnamed(org), courseId)).toMatchObject({ status: 'restored' });
const removeForGood = async (courseId: string) => {
  const seen = await stored.deletion(t.db, courseId);
  expect(await deleteCourseForGood(t.db, unnamed(org), courseId, seen)).toBe('deleted');
};
const stateOf = async (id: string) =>
  (await t.db.select().from(videos).where(eq(videos.id, id)))[0]?.state;
const isSwept = async (videoId: string) =>
  (await claimVideoGarbage(t.db, 1000)).some(({ id }) => id === videoId);
async function usedBytes(): Promise<number> {
  const mine = eq(organisations.id, org);
  const [{ used }] = await t.db
    .select({ used: companyStorageBytes })
    .from(organisations)
    .where(mine);
  return used;
}
async function completing(courseId: string, target: PackageTarget): Promise<string> {
  const upload = { courseId, target, fileName: 'a.mp4', byteSize: 10 };
  const started = await startVideoUpload(t.db, unnamed(org), upload, LIMITS);
  if (started.status !== 'started') {
    throw new Error(started.status);
  }
  await claimCompletion(t.db, org, started.video.id);
  return started.video.id;
}
const attach = (videoId: string) => attachVideo(t.db, unnamed(org), videoId, PROBED);

/** Everything that someone who learns can get of the lesson. */
async function watch({ courseId, itemId, videoId }: Lesson, userId: string) {
  const request = { organisationId: org, userId, courseId, itemId };
  const launched = await launchItem(t.db, request);
  const granted =
    launched.status === 'launched' &&
    (await grantPlayback(t.db, {
      organisationId: org,
      userId,
      attemptId: launched.attempt.id,
      launchId: launched.launchId,
    }));
  const isGranted = granted && granted.status === 'granted';
  const captions = { organisationId: org, userId, videoId, language: 'en' };
  return {
    launched: launched.status,
    file: isGranted && (await mediaFor(t.db, granted.token)) !== undefined,
    preview: (await previewFor(t.db, request)) !== undefined,
    captions: (await captionsFor(t.db, captions)) !== undefined,
  };
}

describe('an uploaded video that is a lesson of a deleted course', () => {
  it('is kept, and still counts', async () => {
    const { courseId, videoId } = await aLesson();
    const used = await usedBytes();
    expect(used).toBeGreaterThan(0);
    await remove(courseId);
    expect([await isSwept(videoId), await stateOf(videoId)]).toEqual([false, 'ready']);
    expect(await usedBytes()).toBe(used);
  });

  it('is watched by nobody, also not by someone whom a server from before enrolled', async () => {
    const lesson = await aLesson();
    await seedCaptions(t.db, org, lesson.videoId);
    await remove(lesson.courseId);
    const { userId } = await seedEnrolment(t.db, org);
    await t.db
      .insert(enrolments)
      .values({ organisationId: org, userId, courseId: lesson.courseId });
    expect(await watch(lesson, userId)).toEqual({
      launched: 'not_found',
      file: false,
      preview: false,
      captions: false,
    });
  });

  it('has captions out of reach until the course is back, or another plays the file', async () => {
    const { courseId, videoId } = await aLesson();
    await seedCaptions(t.db, org, videoId);
    const one = { organisationId: org, videoId };
    const change = () => saveCaptions(t.db, unnamed(org), { videoId, language: 'de', vtt: 'a' }, 9);
    await remove(courseId);
    expect(await listCaptions(t.db, one)).toBeUndefined();
    expect(await change()).toBe('not_found');
    expect(await removeCaptions(t.db, unnamed(org), { videoId, language: 'en' })).toBe(false);

    const other = await aLesson(videoId);
    expect(await listCaptions(t.db, one)).toEqual(['en']);
    await remove(other.courseId);
    expect(await listCaptions(t.db, one)).toBeUndefined();
    await restore(courseId);
    expect([await listCaptions(t.db, one), await change()]).toEqual([['en'], 'saved']);
  });

  it('ends the open uploads to its modules and items, which do not come back with it', async () => {
    const { courseId, moduleId, itemId, videoId } = await aLesson();
    const open = [await completing(courseId, { moduleId }), await completing(courseId, { itemId })];
    await remove(courseId);
    expect(await Promise.all(open.map(stateOf))).toEqual(['deleting', 'deleting']);
    // Their files may still be written.
    expect(await claimVideoGarbage(t.db, 1000)).toEqual([]);
    await restore(courseId);
    for (const id of open) {
      expect(await attach(id)).toEqual({ status: 'not_completing' });
    }
    const items = await t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
    expect(items).toMatchObject([{ id: itemId, videoId }]);
  });

  it('is no answer for someone who completes its upload again', async () => {
    const { courseId, moduleId } = await aLesson();
    const id = await completing(courseId, { moduleId });
    expect(await attach(id)).toMatchObject({ status: 'attached' });
    expect(await findAttachedItem(t.db, org, id)).toMatchObject({ course: { id: courseId } });
    await remove(courseId);
    expect(await findAttachedItem(t.db, org, id)).toBeUndefined();
  });

  it('plays again once the course is restored and published', async () => {
    const lesson = await aLesson();
    const { courseId, itemId, videoId } = lesson;
    await seedCaptions(t.db, org, videoId);
    await remove(courseId);
    await restore(courseId);

    const content = { kind: 'video', completionPercent: 50 } as const;
    const items = [{ id: itemId, title: 'Renamed', description: null, content }];
    const modules = [{ id: lesson.moduleId, title: 'One', items }];
    const saved = await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
    expect(saved).toMatchObject({ status: 'saved' });
    expect(await setPublished(t.db, unnamed(org), courseId, true)).toMatchObject({
      status: 'updated',
    });
    const { userId } = await seedEnrolment(t.db, org);
    const enrolled = await enrol(t.db, { organisationId: org, courseId, userId });
    expect(enrolled.status).toBe('enrolled');
    expect(await watch(lesson, userId)).toEqual({
      launched: 'launched',
      file: true,
      preview: true,
      captions: true,
    });
  });
});

describe('the file of a lesson whose course is deleted for good', () => {
  async function goneForGood(lesson: Lesson) {
    await remove(lesson.courseId);
    await removeForGood(lesson.courseId);
  }

  it('goes, and no longer counts', async () => {
    const lesson = await aLesson();
    await goneForGood(lesson);
    expect(await usedBytes()).toBe(0);
    expect([await isSwept(lesson.videoId), await stateOf(lesson.videoId)]).toEqual([
      true,
      'deleting',
    ]);
    await forgetVideos(t.db, [lesson.videoId]);
    expect(await stateOf(lesson.videoId)).toBeUndefined();
  });

  const OTHERS: [string, (lesson: Lesson) => Promise<unknown>][] = [
    ['a course', ({ videoId }) => seedCourse(t.db, org, wholeOf(videoId))],
    ['an item', ({ videoId }) => aLesson(videoId)],
    ['a copy of the course', ({ courseId }) => copyCourse(t.db, unnamed(org), courseId)],
    [
      'an item of a course that is deleted, too',
      async ({ videoId }) => remove((await aLesson(videoId)).courseId),
    ],
  ];
  const wholeOf = (videoId: string) => {
    const { title: _title, ...content } = fileItem(videoId);
    return { ...content, published: false };
  };
  it.each(OTHERS)('stays while %s plays it', async (_what, usedBy) => {
    const lesson = await aLesson();
    expect(await usedBy(lesson)).not.toBeNull();
    await goneForGood(lesson);
    expect([await isSwept(lesson.videoId), await stateOf(lesson.videoId)]).toEqual([
      false,
      'ready',
    ]);
  });
});

describe('the library and a deleted course that is an uploaded video', () => {
  const library = async () => {
    const page = { organisationId: org, archived: false, limit: 100 };
    return (await listLibraryWithUploads(t.db, page)).items;
  };
  async function film(): Promise<{ id: string; videoId: string }> {
    const id = await seedCourse(t.db, org, EMPTY);
    return { id, videoId: (await seedCourseFile(t.db, org, id)).id };
  }
  const takeInto = async (libraryItemId: string) => {
    const courseId = await seedCourse(t.db, org, EMPTY);
    const modules = [{ title: 'One', items: [{ libraryItemId }] }];
    const saved = await saveCourseModules(t.db, unnamed(org), { courseId, revision: 0, modules });
    return { courseId, status: saved.status };
  };

  it('does not offer it, and what took it before keeps the file for good', async () => {
    const { id, videoId } = await film();
    expect((await takeInto(id)).status).toBe('saved');
    await remove(id);
    expect(await library()).toEqual([]);
    const known = (await takeInto(randomUUID())).status;
    expect((await takeInto(id)).status).toBe(known);
    await removeForGood(id);
    expect([await isSwept(videoId), await stateOf(videoId)]).toEqual([false, 'ready']);
  });

  it('does not count the deleted courses that have the file', async () => {
    const { id, videoId } = await film();
    const { courseId } = await takeInto(id);
    const copy = await copyCourse(t.db, unnamed(org), id);
    const usedIn = async () =>
      (await library()).find((one) => 'video' in one && one.course.id === id)?.usedInCourses;
    expect(await usedIn()).toBe(2);
    await remove(courseId);
    expect(await usedIn()).toBe(1);
    await remove(typeof copy === 'object' ? copy.course.id : '');
    expect(await usedIn()).toBe(0);
    expect(await t.db.$count(videos, sql`${videos.id} = ${videoId}`)).toBe(1);
  });
});
