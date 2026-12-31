import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  expireRemovedLessons,
  type InModules,
  seedInModules,
} from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../../__tests__/file-seeds.js';
import { removalOf } from '../../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { fileItem, READY, seedVideo } from '../../../__tests__/video-seeds.js';
import { claimLessonFileGarbage } from '../../../lesson-files/sweep.js';
import { courseItems, lessonFiles } from '../../../schema.js';
import { claimVideoGarbage } from '../../../videos/sweep.js';
import { launchItem } from '../../items/launch.js';
import { findCourseModules, restoreItem, saveCourseModules } from '../index.js';

type Media = 'file' | 'video';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t?.close());

async function hideMedia(organisationId: string, course: InModules) {
  const { courseId, module, items } = course;
  const draft = await findCourseModules(t.db, organisationId, courseId);
  if (!draft) {
    throw new Error('Could not read course modules');
  }
  expect(
    await saveCourseModules(t.db, unnamed(organisationId), {
      courseId,
      revision: draft.revision,
      wasPublished: true,
      modules: [
        {
          id: module.id,
          title: 'Part',
          items: [{ id: items[1], title: 'Keep', description: null }],
        },
      ],
    }),
  ).toMatchObject({ status: 'saved' });
}

async function swept(kind: Media, id: string) {
  const taken =
    kind === 'file' ? await claimLessonFileGarbage(t.db) : await claimVideoGarbage(t.db);
  return taken.some((file) => file.id === id);
}

async function unusedSince(id: string) {
  const [file] = await t.db.select().from(lessonFiles).where(eq(lessonFiles.id, id));
  return file?.unusedSince;
}

async function expectLastReferenceReleased(kind: Media, id: string) {
  if (kind === 'video') {
    expect(await swept(kind, id)).toBe(true);
    return;
  }
  expect(await swept(kind, id)).toBe(false);
  expect(await unusedSince(id)).toBeInstanceOf(Date);
  await t.db.update(lessonFiles).set({ unusedSince: DAYS_AGO }).where(eq(lessonFiles.id, id));
  expect(await swept(kind, id)).toBe(true);
}

async function sharedLessons(kind: Media, organisationId: string) {
  const id =
    kind === 'file'
      ? await seedLessonFile(t.db, organisationId)
      : (await seedVideo(t.db, organisationId, null, READY)).id;
  const media = kind === 'file' ? { ...FILE_ITEM, fileId: id } : fileItem(id);
  const lessons = [media, { title: 'Keep' }];
  const older = await seedInModules(t.db, organisationId, lessons);
  const younger = await seedInModules(t.db, organisationId, lessons);
  return { id, older, younger };
}

it.each(['file', 'video'] as const)(
  'keeps shared %s bytes while the only remaining reference is a restorable lesson',
  async (kind) => {
    const organisationId = await seedOrganisation(t.db);
    const { id, older, younger } = await sharedLessons(kind, organisationId);
    const [itemId] = younger.items;
    const mediaField = kind === 'file' ? 'fileId' : 'videoId';
    await hideMedia(organisationId, older);
    await hideMedia(organisationId, younger);

    expect(await expireRemovedLessons(t.db, older.courseId)).toEqual({ deleted: 1, released: 0 });
    const references = await t.db
      .select({ id: courseItems.id, removedAt: courseItems.removedAt })
      .from(courseItems)
      .where(eq(courseItems[mediaField], id));
    expect(references).toEqual([{ id: itemId, removedAt: expect.any(Date) }]);
    expect(await swept(kind, id)).toBe(false);
    if (kind === 'file') {
      expect(await unusedSince(id)).toBeNull();
    }

    const { courseId } = younger;
    expect(
      await restoreItem(t.db, unnamed(organisationId), {
        courseId,
        itemId,
        removal: await removalOf(t.db, itemId),
        wasPublished: true,
      }),
    ).toMatchObject({ status: 'restored' });
    expect(await launchItem(t.db, { ...younger, itemId })).toMatchObject({
      status: 'launched',
      item: { id: itemId, [mediaField]: id },
    });
    await hideMedia(organisationId, younger);
    expect(await expireRemovedLessons(t.db, younger.courseId)).toEqual({ deleted: 0, released: 1 });
    await expectLastReferenceReleased(kind, id);
  },
);
