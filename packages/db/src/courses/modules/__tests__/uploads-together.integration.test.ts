import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expireRemovedLessons, seedInModules } from '../../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { seedLibraryItem } from '../../../__tests__/library-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import {
  fileItem,
  PART,
  READY,
  seedCourseFile,
  seedVideo,
} from '../../../__tests__/video-seeds.js';
import { companyStorageBytes } from '../../../company-storage.js';
import { claimLessonFileGarbage } from '../../../lesson-files/index.js';
import * as schema from '../../../schema.js';
import {
  attachVideo,
  claimCompletion,
  claimVideoGarbage,
  startVideoUpload,
} from '../../../videos/index.js';
import { copyCourse } from '../../copy/index.js';
import { saveCourseModules, type SentModule } from '../index.js';

const { attempts, courseItems, courses, lessonFiles, organisations } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const OLD_VIDEO = { ...READY, byteSize: 500, readyAt: DAYS_AGO as unknown as Date };
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 5, openPerOrganisation: 5 };
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 300 } as const;

/** A video and a document added more than a day ago. */
async function files() {
  const { id: videoId } = await seedVideo(t.db, org, null, OLD_VIDEO);
  const readyAt = DAYS_AGO as unknown as Date;
  return { videoId, fileId: await seedLessonFile(t.db, org, { readyAt }) };
}

const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, unnamed(org), { courseId, revision, modules: [{ title: 'One', items }] });
const shownIn = (courseId: string) =>
  t.db
    .select()
    .from(courseItems)
    .where(and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt)))
    .orderBy(courseItems.position);

async function used() {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, org));
  return bytes;
}

/** Which of the two the sweeps take now. */
async function swept({ videoId, fileId }: Awaited<ReturnType<typeof files>>) {
  const isIn = (rows: { id: string }[], id: string) => rows.some((row) => row.id === id);
  return {
    video: isIn(await claimVideoGarbage(t.db, 1000), videoId),
    file: isIn(await claimLessonFileGarbage(t.db, 1000), fileId),
  };
}

/** As the last one, a day after a first sweep saw that nothing names the document. */
async function sweptADayLater(both: Awaited<ReturnType<typeof files>>) {
  await claimLessonFileGarbage(t.db, 1000);
  await t.db
    .update(lessonFiles)
    .set({ unusedSince: DAYS_AGO })
    .where(and(eq(lessonFiles.id, both.fileId), isNotNull(lessonFiles.unusedSince)));
  return swept(both);
}

const document = (fileId: string) => ({
  kind: 'file' as const,
  contentUrl: null,
  completionRule: 'on_confirm' as const,
  fileId,
});

describe('a course with an uploaded video and a document', () => {
  it('shares both with a copy, counts each once, and lets go of both with their lessons', async () => {
    const both = await files();
    const items = [fileItem(both.videoId), { ...FILE_ITEM, fileId: both.fileId }];
    const { courseId, id: enrolmentId, items: ids } = await seedInModules(t.db, org, items);
    const made = await copyCourse(t.db, unnamed(org), courseId);
    const { course: copy } = made as { course: { id: string } };
    const shared = [
      { videoId: both.videoId, fileId: null },
      { videoId: null, fileId: both.fileId },
    ];
    expect(await shownIn(copy.id)).toMatchObject(shared);
    expect(await used()).toBe(1500);

    // People started both, so the rows stay behind.
    const started = { organisationId: org, enrolmentId };
    await t.db
      .insert(attempts)
      .values(ids.map((itemId, at) => ({ ...started, itemId, number: at + 2 })));
    const link = { title: 'Link', description: null, content: LINK_CONTENT };
    expect(await save(courseId, [link])).toMatchObject({ status: 'saved' });
    expect(await swept(both)).toEqual({ video: false, file: false });
    expect(await save(copy.id, [link])).toMatchObject({ status: 'saved' });
    const hidden = () =>
      t.db
        .select()
        .from(courseItems)
        .where(and(eq(courseItems.courseId, courseId), isNotNull(courseItems.removedAt)));
    const retained = await hidden();
    expect(retained).toHaveLength(2);
    expect(retained).toEqual(
      expect.arrayContaining(shared.map((refs) => expect.objectContaining(refs))),
    );
    expect(await used()).toBe(1500);
    expect(await swept(both)).toEqual({ video: false, file: false });
    expect(await expireRemovedLessons(t.db, courseId, copy.id)).toEqual({
      deleted: 2,
      released: 2,
    });
    expect(await hidden()).toMatchObject([
      { videoId: null, fileId: null },
      { videoId: null, fileId: null },
    ]);
    // The document remains counted until the file sweep takes it.
    expect(await used()).toBe(1000);
    expect(await sweptADayLater(both)).toEqual({ video: true, file: true });
    expect(await used()).toBe(0);
  });

  it('takes both from the library in one save', async () => {
    const { fileId } = await files();
    const film = await seedCourse(t.db, org, EMPTY);
    const video = await seedCourseFile(t.db, org, film);
    await t.db.update(courses).set({ completionPercent: 80 }).where(eq(courses.id, film));
    const item = await seedLibraryItem(t.db, org, { ...FILE_ITEM, fileId });
    const courseId = await seedCourse(t.db, org, EMPTY);
    const saved = await save(courseId, [{ libraryItemId: film }, { libraryItemId: item }]);
    expect(saved).toMatchObject({ status: 'saved' });
    expect(await shownIn(courseId)).toMatchObject([
      { kind: 'video', videoId: video.id, fileId: null },
      { kind: 'file', videoId: null, fileId },
    ]);
  });

  it('changes a lesson from one to the other, and lets the first go', async () => {
    const both = await files();
    const { courseId, items } = await seedInModules(t.db, org, [fileItem(both.videoId)]);
    const kept = { id: items[0], title: 'Now a document', description: null };
    const saved = await save(courseId, [{ ...kept, content: document(both.fileId) }]);
    expect(saved).toMatchObject({ status: 'saved' });
    expect(await shownIn(courseId)).toMatchObject([
      { id: items[0], kind: 'file', videoId: null, fileId: both.fileId },
    ]);
    expect(await used()).toBe(1000);

    const film = { courseId, target: { itemId: items[0] }, fileName: 'Film.mp4', byteSize: 10 };
    const started = await startVideoUpload(t.db, unnamed(org), film, LIMITS);
    if (started.status !== 'started') {
      throw new Error(`the upload was refused: ${started.status}`);
    }
    const { id } = started.video;
    await claimCompletion(t.db, org, id);
    expect(await attachVideo(t.db, unnamed(org), id, PROBED)).toMatchObject({ status: 'attached' });
    expect(await shownIn(courseId)).toMatchObject([
      { id: items[0], kind: 'video', videoId: id, fileId: null },
    ]);
    expect(await sweptADayLater(both)).toEqual({ video: true, file: true });
  });

  it('saves neither when the document is not there', async () => {
    const both = await files();
    await t.db.execute(sql`update lesson_files set state = 'deleting' where id = ${both.fileId}`);
    const { courseId, items } = await seedInModules(t.db, org, [fileItem(both.videoId)]);
    const kept = {
      id: items[0],
      title: 'Film',
      description: null,
      content: { kind: 'video' as const, completionPercent: 40 },
    };
    const added = { title: 'Rules', description: null, content: document(both.fileId) };
    const refused = { status: 'no_such_file', fileId: both.fileId };
    expect(await save(courseId, [kept, added])).toEqual(refused);
    expect(await shownIn(courseId)).toMatchObject([
      { videoId: both.videoId, completionPercent: 90 },
    ]);
  });
});
